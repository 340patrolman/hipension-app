// 가구 계산 — 화면 입력(가구·소득·재산)을 엔진 함수에 연결하는 순수 함수. DOM·저장소를 만지지 않는다.
// 금액 단위: 원(연). 규칙 값은 rules JSON(R)과 엔진(E)에서만 온다.

// 어떤 화면에서도 제안하지 않는 것(CLAUDE.md §4). 절감 대안을 만들 때 이 목록과 대조한다.
export const FORBIDDEN = [
  "차명·명의신탁", "위장 세대분리", "소득 누락·축소 신고", "증여 후 증여자가 자금 사용·운용", "실거주 없는 주소 이전",
];

export const STATUS = { employee: "직장가입자", dependent: "피부양자", local: "지역가입자", voluntary: "임의계속가입자" };
export const JOB = { general: "일반(국민연금)", civil: "공무원", teacher: "사립학교 교직원", military: "군인", post: "별정우체국" };

const n = (v) => (Number.isFinite(+v) ? +v : 0);
const f10 = (x) => Math.floor(x / 10) * 10;

export function emptyPerson() {
  return { birthYear: "", status: "employee", job: "general", retireMonth: "", firstAppoint: "",
    salary: "", volSalary: "", business: "", bizRegistered: false, housingRent: false,
    interest: "", dividend: "", divDomestic: "", etfGain: "", publicPension: "", privatePension: "", overseasGain: "", other: "", taxBase: "",
    pensionStartAge: "", pensionExpected: "", afterRetire: "local" };
}
export function emptyState() {
  return { type: "couple", year: 2026, persons: [emptyPerson(), emptyPerson()],
    property: { housePrice: "", oneHouse: true, houseOwner: "0", landPrice: "", landOwner: "0", deposit: "", rent: "" } };
}

const finOf = (p) => n(p.interest) + n(p.dividend) + n(p.etfGain);
const share = (owner, i, single) => (single ? 1 : owner === "joint" ? 0.5 : owner === String(i) ? 1 : 0);

function level(v, marks) { // marks: [{at, warnFrom}]
  let lv = "ok";
  for (const m of marks) {
    if (v > m.at) lv = "over";
    else if (lv !== "over" && v >= m.warnFrom) lv = "warn";
  }
  return lv;
}

// opts.nonsalDeduction: 보수 외 소득 공제액(기본 2,000만 — 1,000만 하향안 비교용). 규칙이 없는 해는 가장 늦은 해 규칙을 쓴다.
export function computeHousehold(E, R, S, opts = {}) {
  const ageYear = S.year || 2026;
  const lastRule = Math.max(...Object.keys(R.health).map(Number));
  const year = R.health[String(ageYear)] ? ageYear : Math.min(Math.max(ageYear, 2026), lastRule);
  const r = R.health[String(year)];
  const DED = opts.nonsalDeduction ?? 20_000_000;
  const single = S.type === "single";
  const P = single ? [S.persons[0]] : S.persons.slice(0, 2);
  const pr = S.property || {};
  const houseBaseAll = n(pr.housePrice) > 0 ? E.houseTaxBase(n(pr.housePrice), !!pr.oneHouse) : 0;
  const landBaseAll = n(pr.landPrice) > 0 ? E.landBldgTaxBase(n(pr.landPrice)) : 0;
  const propBase = (i) => houseBaseAll * share(pr.houseOwner, i, single) + landBaseAll * share(pr.landOwner, i, single);
  const houseless = n(pr.housePrice) <= 0;
  const rentEval = houseless ? E.rentEval(n(pr.deposit), n(pr.rent)) : 0;
  const warnings = [], flags = [];

  // 배당가산액: 배당 가운데 「국내 주식(내국법인) 배당」으로 적은 금액만 대상. 건보에 반영되는 소득은 대체로 2년 전 것이라
  // 지급 연도를 (계산 연도 − 2)로 본다(1~10월 고지 기준 · 11~12월은 1년 전 — 가산율이 바뀌는 2027 지급분에서만 차이).
  const guOf = (p) => E.grossUpAmount(finOf(p), Math.min(n(p.divDomestic), n(p.dividend)), ageYear - 2);
  const depP = (p) => ({ business: n(p.business), biz_registered: !!p.bizRegistered,
    housing_rent_income: p.housingRent ? n(p.business) : 0, other: n(p.other), wage: n(p.salary),
    public_pension: n(p.publicPension), fin: finOf(p), gross_up: guOf(p) });
  const locP = (p) => ({ business: n(p.business), other: n(p.other), fin: finOf(p), gross_up: guOf(p),
    wage_nonsalary: n(p.salary), public_pension: n(p.publicPension) });
  const nonsalP = (p) => ({ business: n(p.business), other: n(p.other), fin: finOf(p), gross_up: guOf(p), public_pension: n(p.publicPension) });

  // 1) 건보 신분 확정 — 피부양자는 요건을 먼저 본다(소득요건은 부부 연동, 재산요건은 개인별)
  const out = P.map((p, i) => {
    const o = { index: i, status: p.status, effStatus: p.status, age: p.birthYear ? ageYear - n(p.birthYear) : null,
      fin: finOf(p), grossUp: guOf(p), propBase: propBase(i), notes: [], gauges: [], health: 0, ltc: 0, healthTotal: 0, np: 0, npNote: "", tax: 0, taxParts: [] };
    if (p.status === "dependent") {
      // 부부 연동(별표1의2 제1호라목)은 배우자가 직장가입자 본인(임의계속 포함)이면 적용하지 않는다 — 공단 실무 기준(B)
      const spSt = !single && P[1 - i] ? P[1 - i].status : null;
      const sp = spSt && spSt !== "employee" && spSt !== "voluntary" ? depP(P[1 - i]) : null;
      const chk = E.dependentCheck(depP(p), sp, o.propBase);
      o.dep = chk;
      if (!chk.eligible) {
        o.effStatus = "local";
        warnings.push({ who: i, level: "over", text: `피부양자 요건 불충족 — ${chk.reason}. 지역가입자로 계산했습니다.` });
      }
    }
    return o;
  });

  // 2) 직장·임의계속: 보수월액(본인 50%) + 보수 외 소득월액(본인 100%), 공단 고지 방식 절사
  out.forEach((o, i) => {
    const p = P[i];
    if (o.effStatus !== "employee" && o.effStatus !== "voluntary") return;
    const sal = o.effStatus === "voluntary" ? n(p.volSalary) : n(p.salary);
    const ep = E.employeePremium(sal / 12, nonsalP(p), year, DED, true);
    o.health = ep.salary_part + ep.nonsalary_part;
    o.healthTotal = ep.total;
    o.ltc = ep.total - o.health;
    o.detail = { kind: o.effStatus, salaryPart: ep.salary_part, nonsalaryPart: ep.nonsalary_part, nonsalaryMonthly: ep.nonsalary_monthly };
    if (o.effStatus === "voluntary") o.notes.push("임의계속: 퇴직 전 평균 보수 기준. 보수 외 소득월액보험료는 따로 붙습니다. 최대 36개월.");
    if (ep.nonsalary_part > 0) o.notes.push("보수 외 소득월액보험료는 회사가 반을 내지 않습니다(본인 전액 부담).");
  });

  // 3) 지역: 세대 단위. 재산은 지역가입자인 세대원 몫만 합산(직장가입자 명의 재산은 제외한다고 가정)
  const locals = out.filter((o) => o.effStatus === "local");
  let local = null;
  if (locals.length) {
    const base = locals.reduce((s, o) => s + o.propBase, 0) + rentEval;
    const lp = E.localPremium(locals.map((o) => locP(P[o.index])), base, year, true);
    local = { ...lp, members: locals.map((o) => o.index), propBase: base, rentEval };
    if (lp.health >= r.hi_max_local) flags.push("지역보험료가 상한에 걸렸습니다.");
    if (rentEval > 0) flags.push("무주택 세대: 전월세 평가액 = (보증금 + 월세×40) × 30% 를 재산에 넣었습니다.");
    flags.push("지역 세대의 재산은 지역가입자 명의 몫만 넣었습니다(가정). 주택 관련 부채 공제는 아직 계산하지 않습니다.");
  }

  // 4) 국민연금
  out.forEach((o, i) => {
    const p = P[i];
    if (o.age === null) { o.npNote = "생년을 넣으면 계산합니다."; return; }
    if (o.age >= 60) { o.npNote = "60세 도달 — 의무가입이 끝났습니다(임의계속가입은 선택)."; return; }
    if (p.job !== "general") { o.npNote = `${JOB[p.job]} — 직역연금 가입자라 국민연금 대상이 아닙니다(기여금은 계산하지 않음).`; return; }
    if (o.effStatus === "employee") {
      const base = Math.min(Math.max(n(p.salary) / 12, r.np_floor), r.np_cap);
      o.np = n(p.salary) > 0 ? f10((base * r.np_rate) / 2) : 0;
      o.npNote = "사업장가입자 — 요율의 절반(나머지는 회사 부담).";
    } else if (o.effStatus === "local" || o.effStatus === "voluntary") {
      const inc = n(p.business) + n(p.salary);
      if (inc > 0) { o.np = E.npLocal(inc, year).premium; o.npNote = "지역가입자 — 신고소득 기준, 전액 본인 부담."; }
      else o.npNote = "신고할 사업·근로소득 없음 — 납부예외 또는 임의가입(선택).";
    } else o.npNote = "소득 없는 피부양자 — 의무가입 아님(임의가입은 선택).";
  });

  // 5) 세금 — 사용자가 옮겨 적은 과세표준에서 출발(산출세액 기준). 연말정산을 다시 짜지 않는다.
  const T = R.tax;
  out.forEach((o, i) => {
    const p = P[i];
    const hasBase = p.taxBase !== "" && p.taxBase !== null && p.taxBase !== undefined;
    const fi = E.financialIncomeTax(o.fin, hasBase ? n(p.taxBase) : 0, 0);
    const nat = fi.total * (1 + T.local);
    o.taxParts.push({ label: hasBase ? `종합소득세 + 금융소득세(${fi.method})` : `금융소득세(${fi.method}) — 과세표준 미입력`, amount: Math.round(nat) });
    if (n(p.privatePension) > 0) {
      const pp = E.privatePensionTax(n(p.privatePension), o.age ?? 60);
      o.taxParts.push({ label: `사적연금(${pp.note})`, amount: Math.round(pp.tax) });
    }
    if (n(p.overseasGain) > 0) o.taxParts.push({ label: "해외주식 양도소득세", amount: Math.round(E.overseasStockTax(n(p.overseasGain))) });
    o.tax = o.taxParts.reduce((s, x) => s + x.amount, 0);
    o.taxHasBase = hasBase;
    if (o.fin > T.fin_threshold) {
      o.notes.push("금융소득 2,000만 초과분은 종합과세됩니다. 세금 쪽은 배당가산액·배당세액공제를 넣지 않은 추정입니다.");
      if (o.grossUp > 0) o.notes.push(`건보 소득에 배당가산액 ${Math.round(o.grossUp).toLocaleString("ko-KR")}원을 더했습니다(2,000만 초과분 중 국내 주식 배당 × ${ageYear - 2 >= 2027 ? 11 : 10}%).`);
      else if (n(p.dividend) > 0) o.notes.push("배당 가운데 국내 주식(회사) 배당을 따로 적으면 배당가산액을 건보 소득에 더해 계산합니다. 지금은 가산 없이 계산했습니다.");
    }
  });

  // 6) 문턱 게이지
  out.forEach((o, i) => {
    const p = P[i];
    o.gauges.push({ key: "fin", label: "금융소득(이자·배당·ETF 차익)", value: o.fin, max: 25_000_000,
      marks: [{ at: 10_000_000, label: "1,000만", warnFrom: 9_500_000 }, { at: 20_000_000, label: "2,000만", warnFrom: 19_000_000 }],
      level: level(o.fin, [{ at: 10_000_000, warnFrom: 9_500_000 }, { at: 20_000_000, warnFrom: 19_000_000 }]),
      msg: o.fin > 20_000_000 ? "2,000만 초과 — 종합과세 대상" : o.fin > 10_000_000 ? "1,000만 초과 — 전액이 건보 소득에 잡힙니다"
        : o.fin >= 9_500_000 ? "1,000만 문턱까지 얼마 안 남았습니다" : "1,000만 이하 — 건보 소득에 안 잡힙니다" });
    if (p.status === "dependent") {
      const v = E.dependentCheck(depP(p), null, 0).income_for_test;
      o.gauges.push({ key: "depinc", label: "피부양자 소득 합계", value: v, max: 25_000_000,
        marks: [{ at: 20_000_000, label: "2,000만", warnFrom: 19_000_000 }], level: level(v, [{ at: 20_000_000, warnFrom: 19_000_000 }]),
        msg: v > 20_000_000 ? "2,000만 초과 — 피부양자 탈락" : v >= 19_000_000 ? "2,000만 문턱까지 얼마 안 남았습니다" : "2,000만 이하" });
      o.gauges.push({ key: "depprop", label: "본인 명의 재산 과표", value: o.propBase, max: 1_100_000_000,
        marks: [{ at: 540_000_000, label: "5.4억", warnFrom: 500_000_000 }, { at: 900_000_000, label: "9억", warnFrom: 850_000_000 }],
        level: level(o.propBase, [{ at: 540_000_000, warnFrom: 500_000_000 }, { at: 900_000_000, warnFrom: 850_000_000 }]),
        msg: o.propBase > 900_000_000 ? "9억 초과 — 피부양자 탈락" : o.propBase > 540_000_000 ? "5.4억 초과 — 소득이 1,000만을 넘으면 탈락" : "5.4억 이하" });
    } else if (p.status === "employee" || p.status === "voluntary") {
      const q = nonsalP(p); const v = q.business + q.other + E.finCounted(q.fin) + q.gross_up + q.public_pension;
      o.gauges.push({ key: "nonsal", label: "보수 외 소득", value: v, max: 25_000_000,
        marks: [{ at: 20_000_000, label: "2,000만", warnFrom: 19_000_000 }], level: level(v, [{ at: 20_000_000, warnFrom: 19_000_000 }]),
        msg: v > 20_000_000 ? "2,000만 초과 — 초과분에 보험료가 따로 붙습니다" : v >= 19_000_000 ? "2,000만 문턱까지 얼마 안 남았습니다" : "2,000만 이하 — 추가 보험료 없음" });
    }
  });

  const healthMonthly = out.reduce((s, o) => s + o.healthTotal, 0) + (local ? local.total : 0);
  const npMonthly = out.reduce((s, o) => s + o.np, 0);
  const taxAnnual = out.reduce((s, o) => s + o.tax, 0);
  if (out.some((o) => o.grossUp > 0)) flags.push("배당가산액은 금융소득 2,000만 초과분 중 국내 주식 배당에만 더했습니다(종합소득세 신고 방식, 등급 B). 공단이 배당 전액에 가산한 금액을 쓰면 보험료가 더 나옵니다.");
  if (out.some((o) => o.fin > 10_000_000 && o.fin <= 20_000_000 && n(P[o.index].dividend) > 0)) flags.push("금융소득 1,000만 초과 2,000만 이하(분리과세)인 사람의 배당에 가산액을 붙이는지는 미확인이라 붙이지 않았습니다.");
  if (out.some((o) => o.status === "dependent")) flags.push("피부양자 소득요건의 부부 연동은 배우자가 직장가입자 본인이면 적용하지 않았습니다(공단 실무 기준, 등급 B).", "피부양자 판정에서 금융소득 1,000만 이하를 빼는 것은 공단 실무 기준입니다(등급 B).");
  if (year !== 2026) flags.push("1세대1주택 공정시장가액비율 특례(43~45%)는 2026년분까지만 확정입니다. 연장된다고 가정했습니다.");
  if (ageYear !== year) flags.push(`${ageYear}년 규칙은 아직 없어 ${year}년 규칙으로 계산했습니다.`);
  return { year: ageYear, ruleYear: year, persons: out, local, warnings, flags,
    totals: { healthMonthly, npMonthly, taxAnnual, annual: (healthMonthly + npMonthly) * 12 + taxAnnual } };
}
