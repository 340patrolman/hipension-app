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
