// ============================================================
// Números no padrão brasileiro.
// Os campos numéricos são <input type="text" inputmode="decimal" data-num> (e não
// type="number"), porque o type="number" pode transformar "12,5" em "125" conforme o
// idioma do navegador. Aqui ficam: o leitor tolerante (vírgula ou ponto), a formatação
// ao sair do campo e a limitação de mínimo/máximo.
// Aceita: "1.234,56"  "1234,56"  "12,5"  "12.5"  "R$ 12,50"  "1.234" (=1234, padrão BR).
// ============================================================

// Lê um número digitado. Devolve NaN se estiver vazio ou inválido (igual ao parseFloat).
function pnum(v) {
  if (typeof v === 'number') return v;
  let s = String(v == null ? '' : v).trim().replace(/\s|R\$|%/gi, '').replace(/[\u2212\u2012-\u2015]/g, '-');
  if (!s || !/^-?[\d.,]+$/.test(s)) return NaN;
  const neg = s[0] === '-';
  if (neg) s = s.slice(1);
  if (s.indexOf(',') >= 0) {                       // vírgula = decimal; pontos = milhar
    const i = s.lastIndexOf(',');
    if (s.indexOf(',') !== i) return NaN;           // duas vírgulas
    const inteiro = s.slice(0, i), frac = s.slice(i + 1);
    if (frac.indexOf('.') >= 0) return NaN;
    s = inteiro.replace(/\./g, '') + '.' + frac;
  } else if (s.indexOf('.') >= 0) {
    const partes = s.split('.');
    if (partes.length > 2) {                        // 1.234.567
      if (/^[1-9]\d{0,2}$/.test(partes[0]) && partes.slice(1).every((p) => p.length === 3)) s = partes.join('');
      else return NaN;
    } else if (/^[1-9]\d{0,2}\.\d{3}$/.test(s)) {   // 1.234 = mil duzentos e trinta e quatro
      s = partes.join('');
    }
  }
  const n = Number(s);
  return isFinite(n) ? (neg ? -n : n) : NaN;
}

// Número -> texto com vírgula, sem separador de milhar ("1234,5"). `fixo` = casas fixas.
function nv(n, fixo) {
  if (n === '' || n == null) return '';
  const x = typeof n === 'number' ? n : pnum(n);
  if (!isFinite(x)) return '';
  let t = fixo != null ? x.toFixed(fixo) : String(Math.round(x * 1e6) / 1e6);
  if (/e/i.test(t)) t = x.toFixed(6).replace(/\.?0+$/, '');
  return t.replace('.', ',');
}

// Todo valor "de máquina" colocado por código (el.value = 0.9 / "12.50") vira texto com vírgula.
(function () {
  const desc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  if (!desc || !desc.set) return;
  Object.defineProperty(HTMLInputElement.prototype, 'value', {
    configurable: true, enumerable: desc.enumerable,
    get: desc.get,
    set(v) {
      if (this.hasAttribute && this.hasAttribute('data-num') && (typeof v === 'number' || /^-?\d+(\.\d+)?$/.test(String(v)))) v = nv(Number(v));
      desc.set.call(this, v);
    },
  });
})();

function numLimites(el) {
  const min = el.getAttribute('min') !== null ? Number(el.getAttribute('min')) : (el.hasAttribute('data-neg') ? -Infinity : 0);
  const max = el.getAttribute('max') !== null ? Number(el.getAttribute('max')) : Infinity;
  return { min: isFinite(min) || min === -Infinity ? min : 0, max };
}

// Ao sair do campo: arruma o texto, aplica mínimo/máximo e marca o que não é número.
document.addEventListener('focusout', (e) => {
  const el = e.target;
  if (!el || el.tagName !== 'INPUT' || !el.hasAttribute('data-num')) return;
  formatarCampoNumerico(el);
  // campos obrigatórios (peso do rolo, vida útil) continuam vermelhos enquanto estiverem zerados
  if (typeof marcarObrigatorios === 'function' && (el.dataset.f === 'pesoRolo' || el.dataset.f === 'vidaUtilHoras')) marcarObrigatorios(el.parentNode);
}, true);

function formatarCampoNumerico(el) {
  const bruto = el.value;
  el.classList.remove('campo-invalido');
  el.removeAttribute('title');
  if (String(bruto).trim() === '') return;
  const n = pnum(bruto);
  if (isNaN(n)) {
    el.classList.add('campo-invalido');
    el.title = 'Isto não parece um número. Use, por exemplo, 12,5';
    return;
  }
  const { min, max } = numLimites(el);
  const lim = Math.min(max, Math.max(min, n));
  const passo = el.getAttribute('step');
  const fixo = (passo === '0.01') ? 2 : null;
  const novo = nv(lim, fixo);
  if (novo !== bruto) el.value = novo;
  if (lim !== n) {
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }
}

// Limpa a marca vermelha assim que o aluno volta a digitar.
document.addEventListener('input', (e) => {
  const el = e.target;
  if (el && el.classList && el.classList.contains('campo-invalido')) { el.classList.remove('campo-invalido'); el.removeAttribute('title'); }
}, true);
