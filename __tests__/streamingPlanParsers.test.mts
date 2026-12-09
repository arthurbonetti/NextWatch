import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

const supabaseStub = `data:text/javascript,${encodeURIComponent(`
  export const createClient = () => ({});
`)}`;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'npm:@supabase/supabase-js@2') {
      return nextResolve(supabaseStub, context);
    }
    return nextResolve(specifier, context);
  },
});

const {
  parseAppleTvHtml,
  parseBrlPrice,
  parseDisneyPlusHtml,
  parseMaxHtml,
  parseNetflixHelpHtml,
  parsePrimeVideoHtml,
} = await import('../supabase/functions/sync-streaming-plans/index.ts');

test('parseBrlPrice handles Brazilian currency values and rejects out-of-range numbers', () => {
  assert.equal(parseBrlPrice('51,90'), 51.9);
  assert.equal(parseBrlPrice('25.90'), 25.9);
  assert.equal(parseBrlPrice('2,00'), null);
  assert.equal(parseBrlPrice('999,99'), null);
  assert.equal(parseBrlPrice('abc'), null);
});

test('parseNetflixHelpHtml extracts all three Netflix plans and ignores extra member fees', () => {
  const html = `
    <section>
      <h2>Preço (real)</h2>
      <ul>
        <li>Padrão com anúncios: R$ 25,90/mês</li>
        <li>Padrão: R$ 51,90/mês. Adicione 1 assinante extra por R$ 11,90/mês com anúncios.</li>
        <li>Premium: R$ 71,90/mês</li>
      </ul>
    </section>
  `;
  assert.deepEqual(parseNetflixHelpHtml(html), [
    { id: 'netflix-padrao-anuncios', monthlyPrice: 25.9 },
    { id: 'netflix-padrao', monthlyPrice: 51.9 },
    { id: 'netflix-premium', monthlyPrice: 71.9 },
  ]);
  assert.deepEqual(parseNetflixHelpHtml('<div>Sem preços</div>'), []);
});

test('parseDisneyPlusHtml extracts Disney+ monthly and annual tiers from comparison table', () => {
  const monthlyHtml = `
    <div>
      <span>Premium</span><span>Padrão</span><span>Padrão com anúncios</span>
      <span>R$&nbsp;69,90 / mês (inclui impostos) 1</span>
      <span>R$&nbsp;49,90 / mês (inclui impostos) 1</span>
      <span>R$&nbsp;29,90 / mês (inclui impostos) 1</span>
    </div>
  `;
  assert.deepEqual(parseDisneyPlusHtml(monthlyHtml), [
    { id: 'disney-padrao-anuncios', monthlyPrice: 29.9 },
    { id: 'disney-padrao', monthlyPrice: 49.9 },
    { id: 'disney-premium', monthlyPrice: 69.9 },
  ]);

  const annualHtml = `
    ${monthlyHtml}
    <div>
      <span>Plano anual Pague em 12 parcelas e economize 30% 2</span>
      <span>R$&nbsp;48,99 / mês durante 12 meses 2</span>
      <span>R$&nbsp;33,99/mês durante 12 meses 2</span>
    </div>
  `;
  assert.deepEqual(parseDisneyPlusHtml(annualHtml), [
    { id: 'disney-padrao-anuncios', monthlyPrice: 29.9 },
    { id: 'disney-padrao', monthlyPrice: 49.9 },
    { id: 'disney-premium', monthlyPrice: 69.9 },
    { id: 'disney-padrao-anual', monthlyPrice: 33.99 },
    { id: 'disney-premium-anual', monthlyPrice: 48.99 },
  ]);
});

test('parseMaxHtml extracts BRL monthly and annual plans from embedded JSON', () => {
  const html = `
    <script>
      const data = [
        {"productName":{"richTextHtml":"<p>Básico com anúncios</p>","plainText":"Básico com anúncios"},"price":{"format":"{{currency}} {{amount}}/{{period}}","currencyCode":"BRL","amount":{"richTextHtml":"<p>29,90</p>","plainText":"29,90"},"period":{"richTextHtml":"<p>mês</p>","plainText":"mês"}},"pricePlan":{"id":"20130"}},
        {"productName":{"richTextHtml":"<p>Standard</p>","plainText":"Standard"},"price":{"format":"{{currency}} {{amount}}/{{period}}","currencyCode":"BRL","amount":{"richTextHtml":"<p>44,90</p>","plainText":"44,90"},"period":{"richTextHtml":"<p>mês</p>","plainText":"mês"}},"pricePlan":{"id":"33893"}},
        {"productName":{"richTextHtml":"<p>Platinum</p>","plainText":"Platinum"},"price":{"format":"{{currency}} {{amount}}/{{period}}","currencyCode":"BRL","amount":{"richTextHtml":"<p>55,90</p>","plainText":"55,90"},"period":{"richTextHtml":"<p>mês</p>","plainText":"mês"}},"pricePlan":{"id":"20137"}},
        {"productName":{"richTextHtml":"<p>Básico com anúncios</p>","plainText":"Básico com anúncios"},"price":{"format":"{{currency}} {{amount}}/{{period}}","currencyCode":"BRL","amount":{"richTextHtml":"<p>22,90</p>","plainText":"22,90"},"period":{"richTextHtml":"<p>mês</p>","plainText":"mês"}},"promotionText":{"richTextHtml":"","plainText":"Preço anual total: R$ 274,80."},"priceAnnotation":{"richTextHtml":"","plainText":"12x"},"pricePlan":{"id":"33946"}},
        {"productName":{"richTextHtml":"<p>Standard</p>","plainText":"Standard"},"price":{"format":"{{currency}} {{amount}}/{{period}}","currencyCode":"BRL","amount":{"richTextHtml":"<p>34,90</p>","plainText":"34,90"},"period":{"richTextHtml":"<p>mês</p>","plainText":"mês"}},"promotionText":{"richTextHtml":"","plainText":"Preço anual total: R$ 418,80."},"priceAnnotation":{"richTextHtml":"","plainText":"12x"},"pricePlan":{"id":"33932"}},
        {"productName":{"richTextHtml":"<p>Platinum</p>","plainText":"Platinum"},"price":{"format":"{{currency}} {{amount}}/{{period}}","currencyCode":"BRL","amount":{"richTextHtml":"<p>44,90</p>","plainText":"44,90"},"period":{"richTextHtml":"<p>mês</p>","plainText":"mês"}},"promotionText":{"richTextHtml":"","plainText":"Preço anual total: R$ 538,80."},"priceAnnotation":{"richTextHtml":"","plainText":"12x"},"pricePlan":{"id":"33936"}}
      ];
    </script>
  `;
  assert.deepEqual(parseMaxHtml(html), [
    { id: 'max-basico-anuncios', monthlyPrice: 29.9 },
    { id: 'max-standard', monthlyPrice: 44.9 },
    { id: 'max-platinum', monthlyPrice: 55.9 },
    { id: 'max-basico-anuncios-anual', monthlyPrice: 22.9 },
    { id: 'max-standard-anual', monthlyPrice: 34.9 },
    { id: 'max-platinum-anual', monthlyPrice: 44.9 },
  ]);
});

test('parsePrimeVideoHtml and parseAppleTvHtml extract Brazilian monthly and bundle/annual prices', () => {
  const primeHtml = `
    <p>O Amazon Prime custará R$ 19,90/mês ou até 12x de R$ 13,90 (R$ 166,80/ano).</p>
    <p>Plano mensal R$ 19,90 por mês após o período de teste</p>
  `;
  assert.deepEqual(parsePrimeVideoHtml(primeHtml), [
    { id: 'prime-mensal', monthlyPrice: 19.9 },
    { id: 'prime-anual', monthlyPrice: 13.9 },
  ]);

  const appleHtml = `
    <p>Assine o Apple&nbsp;TV por apenas R$ 34,90&nbsp;por mês após o período de teste.</p>
    <p>R$ 47,90 ou R$ 64,90, ou R$ 104,90 por mês após o período de teste.</p>
  `;
  assert.deepEqual(parseAppleTvHtml(appleHtml), [
    { id: 'apple-tv-mensal', monthlyPrice: 34.9 },
    { id: 'apple-one-individual', monthlyPrice: 47.9 },
    { id: 'apple-one-familiar', monthlyPrice: 64.9 },
  ]);
});
