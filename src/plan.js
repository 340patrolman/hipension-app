// 계획 계산 — 부부 소득 배분 어시스트, 15년 표, 퇴직 시 비교, 정책 스위치, 알림 달력. 순수 함수(DOM·저장소 없음).
// 모든 금액은 household.computeHousehold 를 다시 불러 얻는다. 여기서 보험료·세금 산식을 따로 만들지 않는다.
import { computeHousehold } from "./household.js";

const n = (v) => (Number.isFinite(+v) ? +v : 0);
const clone = (o) => JSON.parse(JSON.stringify(o));
const finOf = (p) => n(p.interest) + n(p.dividend) + n(p.etfGain);
export const FIRST_YEAR = 2026, LAST_YEAR = 2040;

// ── 4단계: 부부 소득 배분 어시스트 ───────────────────────────
// 두 사람의 금융소득 합계를 누구 명의로 얼마씩 두면 가구 전체 부담(건보+국민연금+세금)이 가장 낮은지 찾는다.
// 합법 범위만: 실제 증여·실제 명의 이전을 전제로 한다. 차명·명의신탁은 다루지 않는다(household.FORBIDDEN).
export function splitAssist(E, R, S, input = {}) {
  if (S.type === "single") return null;
  const cur0 = finOf(S.persons[0]), F = cur0 + finOf(S.persons[1]);
  if (F <= 0) return { total: 0 };
  // 나눠 볼 때도 금융소득의 구성(배당 · 그중 국내 주식 배당)은 두 사람 합계의 비율 그대로 둔다 — 배당가산액이 사라지지 않게
  const dv = (p) => n(p.dividend), dd = (p) => Math.min(n(p.divDomestic), n(p.dividend));
  const rD = (dv(S.persons[0]) + dv(S.persons[1])) / F, rDd = (dd(S.persons[0]) + dd(S.persons[1])) / F;
  const same = (a0) => a0 === cur0;
  const mk = (a0) => { const T = clone(S); if (same(a0)) return T;
    [a0, F - a0].forEach((v, i) => Object.assign(T.persons[i], { interest: v * (1 - rD), dividend: v * rD, divDomestic: v * rDd, etfGain: "" })); return T; };
  const cand = new Set([cur0]);
  for (let k = 0; k <= 20; k++) cand.add(Math.round((F * k) / 20));
  for (const t of [10_000_000, 20_000_000]) for (const v of [t, F - t]) if (v >= 0 && v <= F) cand.add(v);
  const run = (a0, opts) => { const r = computeHousehold(E, R, mk(a0), opts); return { a0, a1: F - a0, annual: r.totals.annual, health: r.totals.healthMonthly * 12, tax: r.totals.taxAnnual, warnings: r.warnings }; };
  const rows = [...cand].sort((a, b) => a - b).map((a0) => run(a0));
  const current = rows.find((x) => x.a0 === cur0);
  let best = current;
  for (const x of rows) if (x.annual < best.annual - 0.5 || (Math.abs(x.annual - best.annual) <= 0.5 && Math.abs(x.a0 - cur0) < Math.abs(best.a0 - cur0))) best = x;
  const saving = current.annual - best.annual;
  const traps = [];
  if (saving > 0) {
    [best.a0, best.a1].forEach((v, i) => {
      const was = i === 0 ? cur0 : F - cur0;
      if (v > 10_000_000 && was <= 10_000_000) traps.push({ level: "warn", text: `${i ? "배우자" : "본인"} 금융소득이 1,000만을 넘게 됩니다. 넘는 순간 전액이 건보 소득에 잡힙니다(이 표의 금액에는 반영됨).` });
      if (v > 20_000_000 && was <= 20_000_000) traps.push({ level: "warn", text: `${i ? "배우자" : "본인"} 금융소득이 2,000만을 넘어 종합과세 대상이 됩니다.` });
    });
    best.warnings.forEach((w) => traps.push({ level: "over", text: `${w.who ? "배우자" : "본인"}: ${w.text}` }));
    const alt = { nonsalDeduction: 10_000_000 };
    const savingAlt = run(cur0, alt).annual - run(best.a0, alt).annual;
    if (Math.abs(savingAlt - saving) > 1000) traps.push({ level: "warn", text: `보수 외 소득 공제가 1,000만으로 내려가면(미확정) 이 배분의 효과는 연 ${Math.round(savingAlt).toLocaleString()}원으로 바뀝니다.` });
    const moved = Math.abs(best.a0 - cur0);
    const y = n(input.yieldPct) / 100;
    if (y > 0) {
      const asset = moved / y, g = E.giftTax(asset, n(input.prior10y), true);
      traps.push({ level: g.tax > 0 ? "over" : "ok", text: `수익률 ${input.yieldPct}%라면 옮길 자산은 약 ${Math.round(asset).toLocaleString()}원입니다. 배우자 증여 10년 합산 6억 공제 뒤 증여세 ${Math.round(g.after_credit).toLocaleString()}원(신고세액공제 반영).` });
    } else traps.push({ level: "warn", text: "소득을 옮기려면 그 소득을 낳는 자산을 실제로 증여해야 합니다. 배우자 증여는 10년 합산 6억까지 공제됩니다. 아래에 수익률을 넣으면 옮길 자산 규모와 증여세를 계산합니다." });
    traps.push({ level: "warn", text: "증여받은 주식을 1년 안에 팔면 증여자의 취득가액으로 양도세를 다시 계산합니다(이월과세 · 등급 B, 원문 미대조)." });
    traps.push({ level: "warn", text: "증여한 자산은 받은 사람이 직접 관리하고 써야 합니다. 준 사람이 계속 굴리거나 쓰면 차명으로 봅니다. 증여 신고도 해야 합니다." });
  }
  return { total: F, rows, current, best, saving, traps };
}

// ── 5단계: 15년 표 ───────────────────────────────────────────
// 국민연금(노령연금) 개시 나이 어림. 1965~68년생 64세, 1969년생~ 65세는 공단 안내(A), 그 앞은 B. 직역연금은 본인이 넣는다.
export function suggestStartAge(p) {
  const b = n(p.birthYear);
  if (!b || p.job !== "general") return "";
  return b <= 1952 ? 60 : b <= 1956 ? 61 : b <= 1960 ? 62 : b <= 1964 ? 63 : b <= 1968 ? 64 : 65;
}
const retireYear = (p) => (p.retireMonth ? parseInt(p.retireMonth.slice(0, 4), 10) : null);
const isJob = (st) => st === "employee" || st === "voluntary";

// y년의 가구 상태. over: { [사람번호]: 'local'|'voluntary'|'dependent' } 로 퇴직 뒤 신분을 바꿔 본다.
export function stateAt(S, y, over = {}) {
  const T = clone(S); T.year = y;
  const N = S.type === "single" ? 1 : 2, events = [];
  for (let i = 0; i < N; i++) {
    const p = T.persons[i], o = S.persons[i], who = i ? "배우자" : "본인", age = o.birthYear ? y - n(o.birthYear) : null, ry = retireYear(o);
    if (ry && y === ry && o.status === "employee") events.push(`${who} 퇴직하는 해(재직 기준으로 계산)`);
    if (ry && y > ry && o.status === "employee") {
      const after = over[i] || o.afterRetire || "local";
      p.salary = ""; p.taxBase = "";
      if (after === "voluntary" && y <= ry + 3) { p.status = "voluntary"; p.volSalary = o.salary; if (y === ry + 3) events.push(`${who} 임의계속 마지막 해(최대 36개월)`); }
      else p.status = after === "dependent" ? "dependent" : "local";
      if (y === ry + 1) events.push(`${who} 퇴직 뒤 첫 해 — ${p.status === "voluntary" ? "임의계속가입" : p.status === "dependent" ? "배우자의 피부양자" : "지역가입자"}`);
    }
    const sa = n(o.pensionStartAge), ex = n(o.pensionExpected);
    if (sa && ex && age !== null) {
      p.publicPension = age >= sa ? ex : "";
      if (age === sa) events.push(`${who} 연금 개시(${sa}세)`);
      if (ry && y > ry && age < sa) events.push(`${who} 소득 공백기(퇴직~연금 개시)`);
    }
    if (age === 60 && o.job === "general") events.push(`${who} 60세 — 국민연금 의무가입 종료`);
    if (age === 65) events.push(`${who} 65세 — 노인세대 경감·기초연금 대상인지 확인`);
  }
  // 배우자의 직장에 얹혀 있던 피부양자는 그 직장이 없어지면 지역가입자가 된다
  if (N === 2) for (let i = 0; i < 2; i++) {
    const p = T.persons[i], sp = T.persons[1 - i];
    const leaned = S.persons[i].status === "dependent" ? isJob(S.persons[1 - i].status) : p.status === "dependent";
    if (p.status === "dependent" && leaned && !isJob(sp.status)) { p.status = "local"; events.push(`${i ? "배우자" : "본인"} 피부양자 자격 없음(배우자가 직장가입자가 아님) — 지역가입자`); }
  }
  return { state: T, events };
}

export function timeline(E, R, S, over = {}) {
  const rows = [];
  let prev = new Set();
  for (let y = FIRST_YEAR; y <= LAST_YEAR; y++) {
    const { state, events } = stateAt(S, y, over);
    const r = computeHousehold(E, R, state);
    r.warnings.forEach((w) => events.push(`${w.who ? "배우자" : "본인"} 피부양자 탈락`));
    const all = new Set(events), fresh = [...all].filter((e) => !prev.has(e)); // 이어지는 상태는 처음 생긴 해에만 적는다
    prev = all;
    rows.push({ year: y, ages: r.persons.map((o) => o.age), statuses: r.persons.map((o) => o.effStatus), events: fresh,
      healthMonthly: r.totals.healthMonthly, npMonthly: r.totals.npMonthly, taxAnnual: r.totals.taxAnnual, annual: r.totals.annual,
      taxPartial: r.persons.some((o) => !o.taxHasBase) });
  }
  return rows;
}

// 퇴직 뒤 첫 해의 세 갈래 비교: 지역가입 / 임의계속가입 / 배우자 직장의 피부양자
export function retireOptions(E, R, S, i) {
  const o = S.persons[i], ry = retireYear(o);
  if (!ry || o.status !== "employee") return null;
  const y = Math.min(Math.max(ry + 1, FIRST_YEAR), LAST_YEAR);
  const spJob = S.type !== "single" && isJob(stateAt(S, y).state.persons[1 - i].status);
  const opts = [["local", "지역가입자로"], ["voluntary", "임의계속가입(최대 36개월)"]];
  if (spJob) opts.push(["dependent", "배우자 직장의 피부양자로"]);
  const list = opts.map(([k, label]) => {
    const { state } = stateAt(S, y, { [i]: k });
    const r = computeHousehold(E, R, state);
    const failed = k === "dependent" && r.persons[i].effStatus !== "dependent";
    return { key: k, label, healthMonthly: r.totals.healthMonthly, failed, reason: failed ? r.warnings.find((w) => w.who === i)?.text : "" };
  });
  const ok = list.filter((x) => !x.failed);
  const best = ok.reduce((a, b) => (b.healthMonthly < a.healthMonthly ? b : a), ok[0]);
  return { year: y, list, best: best.key };
}

// ── 정책 스위치 ──────────────────────────────────────────────
// 계산할 수 있는 미확정 정책만 스위치로 둔다. 나머지는 목록으로만 알린다(기본값은 늘 현행).
export function policyCompare(E, R, S) {
  const now = computeHousehold(E, R, S).totals.annual;
  const alt = computeHousehold(E, R, S, { nonsalDeduction: 10_000_000 }).totals.annual;
  return { switches: [{ key: "nonsal10", label: "직장 보수 외 소득 공제 2,000만 → 1,000만", now, alt, diff: alt - now }],
    infoOnly: R.pending_policies.filter((t) => !t.startsWith("직장 보수외")) };
}

// ── 알림 달력 ────────────────────────────────────────────────
// ── 계좌별 세금 계산 비교: 일반계좌 · ISA · 연금계좌(연금저축·IRP) ─────────────
// 같은 수익을 어느 계좌에서 냈는지에 따라 세금·건보가 어떻게 달라지는지 나란히 계산한다.
// 조건에 따른 계산 비교일 뿐이고 특정 상품을 사라·팔라는 권유가 아니다. 값·출처는 rules tax.accounts.
// 기간 합계로 본다 — ISA 비과세 한도는 해마다가 아니라 계약기간 통틀어 한 번이기 때문이다.
export function accountCompare(E, R, S, input = {}) {
  const A = R.tax.accounts, who = S.type === "single" ? 0 : (n(input.accWho) ? 1 : 0), p = S.persons[who];
  const gain = Math.max(0, n(input.accGain)), years = Math.min(30, Math.max(1, Math.round(n(input.accYears) || A.isa.min_years)));
  const paySaving = Math.max(0, n(input.accPaySaving)), payIrp = Math.max(0, n(input.accPayIrp)), isaBal = Math.max(0, n(input.accIsaBal));
  if (gain + paySaving + payIrp + isaBal <= 0) return { empty: true, who };
  const won = (v) => Math.round(v).toLocaleString("ko-KR");
  // 서민형(ISA 400만) · 세액공제 15% 는 '근로소득만 있는 사람'일 때만 총급여로 어림한다. 그 밖에는 직접 고르게 한다.
  const salaryOnly = n(p.salary) > 0 && !n(p.business) && !n(p.other) && !n(p.publicPension) && !n(p.privatePension) && finOf(p) <= R.tax.fin_threshold;
  const pick = (v, auto) => (v === "y" ? true : v === "n" ? false : auto);
  const lowIsa = pick(input.accIsaLow, salaryOnly && n(p.salary) <= A.isa.low_salary);
  const lowCredit = pick(input.accCreditLow, salaryOnly && n(p.salary) <= A.pension.low_salary);
  const guessed = { isa: input.accIsaLow !== "y" && input.accIsaLow !== "n", credit: input.accCreditLow !== "y" && input.accCreditLow !== "n", salaryOnly };
  const age = n(p.birthYear) ? S.year - n(p.birthYear) : null, ageEnd = age === null ? null : age + years;

  // ① 일반계좌: 그 수익이 금융소득(이자·배당)에 더해질 때 가구 전체 부담이 얼마나 늘어나는지
  const base = computeHousehold(E, R, S);
  const T1 = clone(S); T1.persons[who].interest = n(p.interest) + gain;
  const h1 = computeHousehold(E, R, T1);
  const gTax = (h1.totals.taxAnnual - base.totals.taxAnnual) * years;
  const gHealth = (h1.totals.annual - base.totals.annual) * years - gTax;
  const fin0 = finOf(p), fin1 = fin0 + gain, gNotes = [];
  if (fin0 <= 10_000_000 && fin1 > 10_000_000) gNotes.push("금융소득이 1,000만을 넘어 전액이 건보 소득에 잡힙니다.");
  if (fin0 <= R.tax.fin_threshold && fin1 > R.tax.fin_threshold) gNotes.push("금융소득이 2,000만을 넘어 종합과세 대상이 됩니다.");
  const seen = new Set(base.warnings.map((w) => w.text));
  h1.warnings.filter((w) => !seen.has(w.text)).forEach((w) => gNotes.push(`${w.who ? "배우자" : "본인"}: ${w.text}`));
  const rows = [{ key: "general", label: "일반계좌", tax: gTax, health: gHealth, credit: 0, net: gTax + gHealth, notes: gNotes }];

  // ② ISA: 계약기간 순이익에서 한도까지 비과세, 넘는 금액은 9.9% 분리과세(종합과세·금융소득 2,000만 계산에 안 들어감)
  const isaOk = years >= A.isa.min_years, it = E.isaTax(gain * years, lowIsa);
  rows.push({ key: "isa", label: `ISA(${lowIsa ? "서민형 · 비과세 400만" : "일반형 · 비과세 200만"})`, blocked: !isaOk,
    tax: isaOk ? it.tax : null, health: isaOk ? 0 : null, credit: 0, net: isaOk ? it.tax : null,
    notes: isaOk ? [`${years}년 순이익 ${won(gain * years)}원 가운데 ${won(it.exempt)}원 비과세, 나머지 ${won(it.taxable)}원에 9.9%.`,
      "계좌 안의 손실은 이익에서 먼저 뺍니다(손익통산).", `넣을 수 있는 돈은 해마다 2,000만씩 늘어나고(안 넣은 한도는 이월) 통틀어 1억까지입니다.`]
      : [`가입하고 ${A.isa.min_years}년이 되기 전에 해지하면 덜 낸 세금을 도로 냅니다(넣은 원금만큼 꺼내는 것은 괜찮습니다). ${years}년 안에 쓸 돈이면 일반계좌와 같다고 봅니다.`] });

  // ③ 연금계좌: 넣을 때 세액공제, 굴리는 동안 세금 없음(과세이연), 꺼낼 때 과세
  // 세액공제는 종합소득 산출세액에서 빼는 것이라 낼 세금보다 많이 받을 수 없다. 과세표준을 넣었으면 그 세금(지방소득세 포함)까지만.
  const hasBase = p.taxBase !== "" && p.taxBase !== null && p.taxBase !== undefined;
  const taxCap = hasBase ? E.incomeTax(n(p.taxBase)) * (1 + R.tax.local) : Infinity;
  const cr0 = E.pensionCredit(paySaving, payIrp, lowCredit), cr = { ...cr0, credit: Math.min(cr0.credit, taxCap), capped: cr0.credit > taxCap };
  const creditTotal = cr.credit * years;
  const out = gain * years + cr.eligible * years; // 꺼낼 때 과세되는 돈 = 운용 수익 + 공제받은 원금
  const canPension = years >= A.pension.min_years && (ageEnd === null || ageEnd >= A.pension.start_age);
  const pr = R.tax.priv_pension_rates, rate = ageEnd !== null && ageEnd >= 80 ? pr["80+"] : ageEnd !== null && ageEnd >= 70 ? pr["70-79"] : pr["55-69"];
  const later = canPension ? out * rate : E.pensionOutTax(out);
  const pNotes = [];
  if (paySaving + payIrp > 0) pNotes.push(cr.capped ? `해마다 ${won(cr.eligible)}원이 공제 대상이지만, 넣으신 과세표준으로 낼 세금이 ${won(taxCap)}원이라 그만큼만 빠집니다.`
    : `해마다 ${won(cr.eligible)}원이 공제 대상이고 ${lowCredit ? "16.5%" : "13.2%"}인 ${won(cr.credit)}원이 세금에서 빠집니다.`);
  if (paySaving > A.pension.cap_saving) pNotes.push("연금저축은 600만까지만 공제 대상입니다. 넘는 금액은 공제는 없지만 꺼낼 때 세금도 없습니다.");
  pNotes.push(canPension ? `${A.pension.start_age}세 이후 연금으로 나눠 받으면 ${(rate * 100).toFixed(1)}%(70대 4.4% · 80대 3.3%). 한 해 1,500만을 넘게 받으면 종합과세나 16.5% 가운데 고릅니다.`
    : `${years}년 뒤 ${ageEnd === null ? "" : `${ageEnd}세에 `}꺼내면 연금 수령 조건(${A.pension.start_age}세 이후 · 가입 ${A.pension.min_years}년)이 안 돼 16.5%를 냅니다. 받은 공제보다 더 낼 수 있습니다.`);
  pNotes.push("꺼낼 때는 공제받지 않은 원금이 먼저 나가는 것으로 봅니다. 그 돈에는 세금이 없습니다.");
  if (payIrp > 0) pNotes.push("IRP는 주택 구입·전세 보증금(무주택)·장기 요양 의료비·파산·재난 같은 법정 사유가 있어야 일부만 꺼낼 수 있습니다. 연금저축은 사유 없이 꺼낼 수 있습니다(세금은 위와 같음).");
  pNotes.push("원래 세금이 없는 국내 주식형 ETF 매매차익도 연금계좌에서는 꺼낼 때 과세됩니다(등급 B).");
  rows.push({ key: "pension", label: "연금계좌(연금저축 · IRP)", tax: later, health: 0, credit: creditTotal, net: later - creditTotal, canPension, notes: pNotes });

  let best = null;
  for (const r of rows) if (!r.blocked && (best === null || r.net < best.net - 0.5)) best = r;

  // ④ ISA 만기 자금을 연금계좌로 옮길 때 늘어나는 세액공제
  let transfer = null;
  if (isaBal > 0) {
    const t = E.pensionCredit(paySaving, payIrp, lowCredit, isaBal);
    transfer = { amount: isaBal, extraBase: t.eligible - cr.eligible, extraCredit: Math.max(0, Math.min(t.credit, taxCap) - cr.credit),
      notes: [`옮긴 돈의 10%(300만까지)만큼 공제 한도가 늘어납니다. 옮긴 돈도 납입액이라 연 한도(연금저축 600만 · 합계 900만)가 비어 있으면 그만큼도 채웁니다.`,
        `ISA 계약기간이 끝난 날부터 ${A.isa.to_pension_days}일 안에 옮겨야 합니다. 가입 3년이 지난 뒤 옮기면 그날 만기가 된 것으로 봅니다.`,
        "옮긴 뒤에는 연금계좌 규칙을 따릅니다. 55세 전이나 연금 아닌 방식으로 꺼내면 공제받은 금액과 수익에 16.5%를 냅니다.",
        "연금계좌에 한 해 넣을 수 있는 돈은 1,800만이고, 옮기는 ISA 만기 자금은 그 밖입니다."] };
  }

  const flags = [
    "연금계좌에서 받는 연금은 법령 글자로는 건보 소득에 들어갑니다(시행령 §41 · 시행규칙 §44). 공단이 실제로 매기는지는 미확인이라 0원으로 계산했습니다. 매기게 되면 받는 금액의 50%가 소득으로 잡힙니다.",
    "ISA 9% 분리과세분을 건보 소득에 넣는지도 미확인이라 0원으로 계산했습니다. ISA 비과세분은 법령상 건보 소득에서 빠집니다.",
    "ISA 가입 조건(금융소득종합과세 대상자 제한 여부)은 현행 조문에서 확인하지 못했습니다. 가입할 때 금융회사에서 확인하세요.",
    "2026 세제개편안(생산적금융 ISA · 일반 ISA 만기 제한)은 현행 법에 없어 반영하지 않았습니다.",
  ];
  if (guessed.isa && !salaryOnly) flags.push("ISA 서민형(비과세 400만) 여부를 소득으로 가릴 수 없어 일반형으로 계산했습니다. 총급여 5,000만 이하이거나 종합소득금액 3,800만 이하면 서민형을 고르세요.");
  if (guessed.credit && !salaryOnly && paySaving + payIrp + isaBal > 0) flags.push("세액공제율을 12%(13.2%)로 계산했습니다. 종합소득금액이 4,500만 이하면 15%(16.5%)를 고르세요.");
  if (!hasBase && paySaving + payIrp + isaBal > 0) flags.push("세액공제는 종합소득세(근로·사업·종합과세되는 소득의 세금)에서 빼 주는 것입니다. 과세표준을 넣지 않아 공제를 다 받는다고 보고 계산했습니다. 낼 종합소득세가 없으면 공제도 없습니다.");
  if (age === null) flags.push("생년을 넣지 않아 55세 조건은 채운 것으로 계산했습니다.");
  return { who, gain, years, lowIsa, lowCredit, age, ageEnd, rows, best: gain > 0 && best ? best.key : null, transfer, flags,
    disclaimer: "조건에 따른 세금 계산 비교입니다. 어떤 상품을 사거나 팔라는 뜻이 아니며 수익률·원금 손실은 계산에 없습니다. 판단은 본인이 합니다." };
}

const pad = (x) => String(x).padStart(2, "0");
export function calendar(S, giftDate) {
  const items = [
    { when: "5월", text: "종합소득세 신고(5.1~5.31). 금융소득 2,000만 초과·사업소득이 있으면 신고합니다. 홈택스 금융소득 조회가 열립니다." },
    { when: "6월", text: "금융소득 중간 점검 — 상반기 이자·배당이 사람별 1,000만 문턱의 절반을 넘었는지 봅니다." },
    { when: "7월", text: "국민연금 기준소득월액 상·하한이 바뀌는 달." },
    { when: "10월", text: "금융소득 점검 — 연말까지 받을 이자·배당·ETF 차익을 더해 950만·1,900만에 가까운지 봅니다." },
    { when: "11월", text: "건보료가 새 소득·재산 자료로 다시 매겨지는 달. 고지서를 지난달과 견줍니다." },
    { when: "12월", text: "연말 전 마지막 점검 — 만기·매도 시점을 해를 넘겨 받을 수 있는지 봅니다(실제 받는 날 기준)." },
  ];
  const N = S.type === "single" ? 1 : 2;
  for (let i = 0; i < N; i++) {
    const p = S.persons[i];
    if (p.retireMonth && p.status === "employee") items.push({ when: p.retireMonth.replace("-", "."), key: true,
      text: `${i ? "배우자" : "본인"} 퇴직 — 임의계속가입은 퇴직 뒤 처음 받는 지역보험료 고지서의 납부기한에서 2개월 안에 신청해야 합니다. 놓치면 못 합니다.` });
  }
  if (giftDate && /^\d{4}-\d{2}-\d{2}$/.test(giftDate)) {
    const [y, m, d] = giftDate.split("-").map(Number);
    const due = new Date(y, m + 3, 0); // 증여일이 속한 달의 말일부터 3개월
    items.push({ when: `${due.getFullYear()}.${pad(due.getMonth() + 1)}.${pad(due.getDate())}`, key: true, text: "증여세 신고기한(증여일이 속한 달의 말일부터 3개월 · 등급 B). 공제 범위 안이어도 신고해 두어야 증빙이 됩니다." });
    items.push({ when: `${y + 1}.${pad(m)}.${pad(d)}`, key: true, text: "증여받은 주식을 이월과세 없이 팔 수 있게 되는 날(증여 뒤 1년 · 등급 B)." });
  }
  return items;
}
