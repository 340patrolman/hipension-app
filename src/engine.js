// 계산 엔진 (reference/engine.py 이식본). 순수 함수, 화면 코드와 분리. 금액 단위: 원.
// 규칙 값은 rules JSON에서 주입한다(loadRules). 바꾸지 말 것: 보수외 소득월액보험료는 본인 100% (법 §69④2, §76①).
export function makeEngine(R) {
  const H = (y) => R.health[String(y)];
  const T = R.tax;
  const UP = R.property_score_table.upper_manwon, PT = R.property_score_table.points;
  const INF = Infinity;
  const br = (arr) => arr.map(([a, b, c]) => [a === null ? INF : a, b, c]);

  function propertyPoints(taxBase) {
    const net = (taxBase - R.property_score_table.deduction_won) / 10000;
    if (net <= 0) return 0;
    let i = UP.findIndex((u) => net <= u);
    return PT[i === -1 ? PT.length - 1 : i];
  }
  const rentEval = (dep, rent) => (dep + rent * 40) * 0.30;
  function houseTaxBase(p, oneHouse = true) {
    if (!oneHouse) return p * 0.60;
    return p <= 3e8 ? p * 0.43 : p <= 6e8 ? p * 0.44 : p * 0.45;
  }
  const landBldgTaxBase = (p) => p * 0.70;
  const finCounted = (f) => (f <= 10_000_000 ? 0 : f);
  // 배당가산액(소득세법 §17③ 단서). 금융소득(가산 전)이 2,000만 이하면 0. 초과분 가운데 가산 대상 배당에만 붙는다
  // (§56④ · 시행령 §116의2 신고 방식 · B: 건보가 같은 금액을 쓰는지는 공단 확인 대상). 가산율은 규칙 JSON.
  const GU = T.gross_up_rate;
  const grossUpAmount = (fin, eligibleDiv, paidYear = 2026) => (fin <= T.fin_threshold ? 0
    : Math.min(Math.max(0, eligibleDiv), fin - T.fin_threshold) * (paidYear >= 2027 ? GU["2027_지급분부터"] : GU["2026_지급분"]));
  // 건보 소득에 더하는 가산액. 시행규칙 §44①2 · 대법원 2018.5.11. 2015두38337. 이자·배당이 1,000만 이하라 빠질 때는 같이 빠진다.
  const gu = (p) => ((p.fin || 0) > 10_000_000 ? p.gross_up || 0 : 0);
  const evalIncome = (p) => (p.business || 0) + (p.other || 0) + finCounted(p.fin || 0) + gu(p)
    + 0.5 * ((p.wage_nonsalary || 0) + (p.public_pension || 0));

  const f10 = (x) => Math.floor(x / 10) * 10; // 공단 고지: 10원 미만 절사
  function localPremium(members, propTaxBase, year = 2026, nhisRound = false) {
    const r = H(year);
    const inc = members.reduce((s, m) => s + evalIncome(m), 0);
    const incPrem = inc <= 3_360_000 ? r.hi_min : (inc / 12) * r.hi_rate;
    const pts = propertyPoints(propTaxBase);
    const propPrem = pts * r.point_won;
    let hi = Math.min(incPrem + propPrem, r.hi_max_local);
    let ltc = hi * r.ltc_ratio;
    if (nhisRound) { hi = f10(hi); ltc = f10(hi * r.ltc_ratio); }
    return { eval_income: inc, income_prem: Math.round(incPrem), prop_points: pts, prop_prem: Math.round(propPrem),
      health: Math.round(hi), ltc: Math.round(ltc), total: Math.round(hi + ltc), annual: Math.round((hi + ltc) * 12) };
  }

  // 보수 외 소득 평가액(연). 법 §71① · 시행규칙 §44②: 평가 전 합계에서 공제액을 먼저 빼고 종류별 비율로 평가.
  function nonsalaryEval(p, deduction = 20_000_000) {
    const raw = (p.business || 0) + (p.other || 0) + finCounted(p.fin || 0) + gu(p) + (p.wage_nonsalary || 0) + (p.public_pension || 0);
    if (raw <= deduction) return 0;
    return ((raw - deduction) * evalIncome(p)) / raw;
  }

  function employeePremium(salaryMonthly, nonsalary, year = 2026, deduction = 20_000_000, nhisRound = false) {
    const r = H(year);
    const base = salaryMonthly * r.hi_rate * 0.5;
    const ev = nonsalaryEval(nonsalary, deduction);
    const extra = (ev / 12) * r.hi_rate; // 본인 100%
    if (nhisRound) {
      const eh = f10(extra), el = f10(eh * r.ltc_ratio), bh = f10(base), bl = f10(bh * r.ltc_ratio);
      return { salary_part: bh, nonsalary_part: eh, total: bh + bl + eh + el, nonsalary_monthly: eh + el, nonsalary_annual: (eh + el) * 12 };
    }
    const hi = base + extra, ltc = hi * r.ltc_ratio;
    return { salary_part: Math.round(base), nonsalary_eval: ev, nonsalary_part: Math.round(extra),
      total: Math.round(hi + ltc), annual: Math.round((hi + ltc) * 12),
      nonsalary_annual: Math.round(extra * (1 + r.ltc_ratio) * 12) };
  }

  function voluntaryContinuation(avgSalaryMonthly, year = 2026) {
    const r = H(year); const hi = avgSalaryMonthly * r.hi_rate * 0.5; const ltc = hi * r.ltc_ratio;
    return { total: Math.round(hi + ltc), annual: Math.round((hi + ltc) * 12) };
  }

  function dependentCheck(person, spouse, propTaxBase, sibling = false) {
    const raw = (p) => (p.business || 0) + (p.other || 0) + (p.wage || 0) + (p.public_pension || 0) + finCounted(p.fin || 0) + gu(p);
    const incomeOk = (p) => {
      if ((p.business || 0) > 0 && p.biz_registered) return [false, "사업자등록 + 사업소득 1원 이상"];
      if ((p.housing_rent_income || 0) > 0) return [false, "주택임대소득 있음(등록 여부 무관)"];
      if ((p.business || 0) > 5_000_000) return [false, "미등록 사업소득 500만 초과"];
      if (raw(p) > 20_000_000) return [false, `소득 합계 ${raw(p).toLocaleString()}원 > 2,000만`];
      return [true, "OK"];
    };
    let [ok, why] = incomeOk(person);
    if (ok && spouse) { const [s, sw] = incomeOk(spouse); if (!s) { ok = false; why = `배우자 소득요건 불충족 → 부부 동반 탈락 (${sw})`; } }
    if (ok) {
      const cap = sibling ? 1.8e8 : 9e8;
      if (propTaxBase > cap) { ok = false; why = `재산 과표 초과`; }
      else if (!sibling && propTaxBase > 5.4e8 && raw(person) > 10_000_000) { ok = false; why = "재산 과표 5.4억~9억 구간에서 소득 1,000만 초과"; }
    }
    return { eligible: ok, reason: why, income_for_test: raw(person) };
  }

  function npLocal(annualIncome, year = 2026) {
    const r = H(year);
    const m = Math.min(Math.max(annualIncome / 12, r.np_floor), r.np_cap);
    const prem = Math.floor((m * r.np_rate) / 10) * 10;
    return { base_monthly: Math.round(m), premium: prem, annual: prem * 12, at_cap: annualIncome / 12 >= r.np_cap };
  }
  const npAdjust = (base, shift) => (shift < 0 ? base * (1 - 0.06 * Math.min(5, -shift)) : base * (1 + 0.072 * Math.min(5, shift)));

  function incomeTax(tb) {
    if (tb <= 0) return 0;
    for (const [top, rate, quick] of br(T.brackets)) if (tb <= top) return tb * rate - quick;
  }
  function financialIncomeTax(fin, otherTaxBase, grossUp = 0) {
    const baseOther = incomeTax(Math.max(0, otherTaxBase));
    if (fin <= T.fin_threshold) return { total: fin * T.fin_rate + baseOther, extra_vs_separate: 0, method: "분리과세" };
    const a = T.fin_threshold * T.fin_rate + incomeTax(otherTaxBase + fin - T.fin_threshold + grossUp);
    const b = fin * T.fin_rate + baseOther;
    const total = Math.max(a, b);
    return { total, extra_vs_separate: total - b, method: a >= b ? "종합과세" : "비교과세(분리 쪽이 큼)" };
  }
  function privatePensionTax(amount, age) {
    if (amount <= T.priv_pension_cap) {
      const rate = age >= 80 ? T.priv_pension_rates["80+"] : age >= 70 ? T.priv_pension_rates["70-79"] : T.priv_pension_rates["55-69"];
      return { tax: amount * rate, rate, note: "저율 분리과세" };
    }
    return { tax: amount * T.priv_pension_over_rate, rate: T.priv_pension_over_rate, note: "16.5% 분리과세 선택 가정" };
  }
  // 계좌별 세금 (조세특례제한법 §91의18 · 소득세법 §59의3 · §129) — 금액은 지방소득세 포함
  function isaTax(gain, low = false) {
    const a = T.accounts.isa, exempt = low ? a.exempt_low : a.exempt, taxable = Math.max(0, gain - exempt);
    return { exempt: Math.min(Math.max(0, gain), exempt), taxable, tax: taxable * a.rate * (1 + T.local) };
  }
  function pensionCredit(saving, irp = 0, low = false, transfer = 0, toIrp = false) {
    const a = T.accounts.pension;
    const s = saving + (toIrp ? 0 : transfer), r = irp + (toIrp ? transfer : 0);
    const base = Math.min(Math.min(s, a.cap_saving) + r, a.cap_total);
    const extra = Math.min(transfer * a.isa_extra_rate, a.isa_extra_cap);
    const eligible = Math.min(s + r, base + extra), rate = low ? a.credit_rate_low : a.credit_rate;
    return { eligible, extra, rate, credit: eligible * rate * (1 + T.local) };
  }
  const pensionOutTax = (amount) => amount * T.accounts.pension.nonpension_rate * (1 + T.local);
  function pensionIncomeDeduction(x) {
    const d = x <= 3.5e6 ? x : x <= 7e6 ? 3.5e6 + (x - 3.5e6) * 0.4 : x <= 14e6 ? 4.9e6 + (x - 7e6) * 0.2 : 6.3e6 + (x - 14e6) * 0.1;
    return Math.min(d, 9e6);
  }
  const overseasStockTax = (g) => Math.max(0, g - T.overseas_deduct) * T.overseas_rate;
  function giftTax(value, prior10y = 0, spouse = true) {
    const base = Math.max(0, value + prior10y - (spouse ? T.gift_spouse : 0));
    let tax = 0;
    for (const [top, rate, quick] of br(T.gift_brackets)) if (base <= top) { tax = base * rate - quick; break; }
    return { taxbase: base, tax, after_credit: tax * (1 - T.gift_filing_credit) };
  }

  return { propertyPoints, rentEval, houseTaxBase, landBldgTaxBase, finCounted, grossUpAmount, evalIncome, nonsalaryEval, localPremium, employeePremium,
    voluntaryContinuation, dependentCheck, npLocal, npAdjust, incomeTax, financialIncomeTax, privatePensionTax,
    pensionIncomeDeduction, overseasStockTax, giftTax, isaTax, pensionCredit, pensionOutTax };
}
