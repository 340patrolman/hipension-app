// 화면 코드. 계산은 engine.js·household.js(순수 함수)가 하고 여기서는 입력·표시·기기 안 저장만 한다.
// 외부 요청 0건: 같은 출처의 rules JSON 하나만 읽는다. 입력값은 localStorage 밖으로 나가지 않는다.
import { makeEngine } from "./engine.js";
import { computeHousehold, emptyState, emptyPerson, STATUS, JOB, FORBIDDEN } from "./household.js";
import { accountCompare, splitAssist, timeline, retireOptions, policyCompare, calendar, suggestStartAge } from "./plan.js";
import { FIELDS, PROP_FIELDS, askOne, askAll, parseAnswer } from "./guide.js";

const KEY = "hipension_v1", KEY_OFF = "hipension_nosave";
const $ = (s, el = document) => el.querySelector(s);
const won = (v) => Math.round(v).toLocaleString("ko-KR");
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const STEPS = [["home", "가구"], ["income", "소득"], ["prop", "재산"], ["result", "결과"], ["save", "절감"], ["plan", "계획"]];
const PLAN0 = { yieldPct: "", prior10y: "", giftDate: "", nonsal10: false,
  accWho: "0", accGain: "", accYears: "", accPaySaving: "", accPayIrp: "", accIsaBal: "", accIsaLow: "", accCreditLow: "" };
const man1 = (v) => (Math.abs(v) >= 1e6 ? Math.round(v / 1e4).toLocaleString("ko-KR") : (Math.round(v / 1e3) / 10).toLocaleString("ko-KR")) + "만";
const WHO = ["본인", "배우자"];
let R, E, S, step = "home", who = 0;

function manText(v) { // 1,234만 5,000원 식 읽기 도움
  if (!v) return "";
  const neg = v < 0; v = Math.abs(Math.round(v));
  const eok = Math.floor(v / 1e8), man = Math.floor((v % 1e8) / 1e4), rest = v % 1e4;
  return (neg ? "−" : "") + [eok ? `${eok.toLocaleString()}억` : "", man ? `${man.toLocaleString()}만` : "", rest ? `${rest.toLocaleString()}` : ""].filter(Boolean).join(" ") + "원";
}
const saveOff = () => localStorage.getItem(KEY_OFF) === "1";
function load() {
  try { const j = JSON.parse(localStorage.getItem(KEY) || "null"); if (j && j.persons) return { ...emptyState(), ...j, persons: j.persons.map((p) => ({ ...emptyPerson(), ...p })), property: { ...emptyState().property, ...j.property } }; }
  catch (e) { console.warn("저장값을 읽지 못해 새로 시작합니다", e); }
  return null;
}
function save() { if (!saveOff()) localStorage.setItem(KEY, JSON.stringify(S)); }
const getPath = (path) => path.split(".").reduce((o, k) => o[k], S);
function setPath(path, v) { const ks = path.split("."); const last = ks.pop(); ks.reduce((o, k) => o[k], S)[last] = v; }
const nPersons = () => (S.type === "single" ? 1 : 2);
const calc = () => computeHousehold(E, R, S);

// ── 입력칸 조각 ─────────────────────────────────────────────
function money(path, f, scope) {
  const v = getPath(path);
  return `<div class="fld"><div class="fld-h"><label for="${path}">${esc(f.label)}</label>
    ${scope ? `<button type="button" class="link" data-guide="${f.key}" data-scope="${scope}">자료 가져오기</button>` : ""}</div>
    <div class="inp"><input id="${path}" data-money="${path}" inputmode="numeric" autocomplete="off" placeholder="0" value="${v === "" ? "" : won(v)}"><span>원</span></div>
    <p class="hint">${esc(f.hint)} <b class="man" data-man="${path}">${manText(+v)}</b></p></div>`;
}
const sel = (path, opts, label) => `<div class="fld"><label for="${path}">${label}</label><select id="${path}" data-sel="${path}">${
  Object.entries(opts).map(([k, t]) => `<option value="${k}"${String(getPath(path)) === k ? " selected" : ""}>${t}</option>`).join("")}</select></div>`;
const chk = (path, label) => `<label class="chk"><input type="checkbox" data-chk="${path}"${getPath(path) ? " checked" : ""}><span>${label}</span></label>`;
const whoTabs = () => nPersons() < 2 ? "" : `<div class="seg" role="tablist">${WHO.map((w, i) =>
  `<button type="button" role="tab" aria-selected="${who === i}" data-who="${i}">${w}</button>`).join("")}</div>`;

// ── 화면 ────────────────────────────────────────────────────
function viewHome() {
  const kinds = [["single", "독신", "혼자 사는 세대"], ["one", "부부 · 외벌이", "한 사람이 직장, 배우자는 피부양자"], ["two", "부부 · 맞벌이", "두 사람 모두 직장"]];
  const people = Array.from({ length: nPersons() }, (_, i) => {
    const p = S.persons[i], b = `persons.${i}`;
    return `<section class="card"><h2>${WHO[i]}</h2>
      <div class="grid2"><div class="fld"><label for="${b}.birthYear">태어난 해</label>
        <div class="inp"><input id="${b}.birthYear" data-num="${b}.birthYear" inputmode="numeric" maxlength="4" placeholder="예: 1968" value="${esc(p.birthYear)}"><span>년</span></div></div>
      ${sel(`${b}.status`, STATUS, "건강보험 신분")}</div>
      <div class="grid2">${sel(`${b}.job`, JOB, "직역(연금 종류)")}
      <div class="fld"><label for="${b}.retireMonth">퇴직 예정월</label><input type="month" id="${b}.retireMonth" data-txt="${b}.retireMonth" value="${esc(p.retireMonth)}"></div></div>
      ${p.job === "civil" ? `<div class="fld"><label for="${b}.firstAppoint">공무원 최초 임용일</label><input type="date" id="${b}.firstAppoint" data-txt="${b}.firstAppoint" value="${esc(p.firstAppoint)}">
        <p class="hint">연금 개시 나이를 가르는 기준입니다(15년 표에서 씁니다).</p></div>` : ""}
    </section>`;
  }).join("");
  return `<section class="card"><h2>가구 형태</h2><div class="kinds">${kinds.map(([k, t, d]) =>
    `<button type="button" class="kind" data-kind="${k}" aria-pressed="${S.kind === k}"><b>${t}</b><span>${d}</span></button>`).join("")}</div>
    <p class="hint">고르면 건강보험 신분을 그에 맞게 채워 둡니다. 아래에서 사람별로 바꿀 수 있습니다(퇴직·지역가입 등).</p></section>${people}`;
}
function viewIncome() {
  const p = S.persons[who], b = `persons.${who}`, iy = S.year - 1;
  const fs = FIELDS.filter((f) => !f.only || f.only === p.status);
  const one = (k) => money(`${b}.${k}`, FIELDS.find((f) => f.key === k), "income");
  return `${whoTabs()}
  <section class="card tip"><h2>${WHO[who]}의 ${iy}년 소득</h2>
    <p>가장 최근에 확정된 해(${iy}년 귀속)의 연간 금액을 넣습니다. 없는 소득은 비워 두세요.</p>
    <button type="button" class="btn sub" data-askall="income">AI 비서에게 한꺼번에 맡기기</button></section>
  <section class="card"><h2>일해서 번 돈</h2>${one("salary")}${p.status === "voluntary" ? one("volSalary") : ""}${one("business")}
    <div class="chks">${chk(`${b}.bizRegistered`, "사업자등록이 있습니다")}${chk(`${b}.housingRent`, "이 사업소득은 주택임대소득입니다")}</div></section>
  <section class="card"><h2>금융소득</h2>${one("interest")}${one("dividend")}${one("divDomestic")}${one("etfGain")}</section>
  <section class="card"><h2>연금</h2>${one("publicPension")}${one("privatePension")}</section>
  <section class="card"><h2>그 밖</h2>${one("overseasGain")}${one("other")}</section>
  <section class="card"><h2>세금 계산의 출발점</h2>${one("taxBase")}</section>
  <p class="count">${fs.length}칸 중 ${fs.filter((f) => p[f.key] !== "").length}칸 입력</p>`;
}
function viewProp() {
  const pr = S.property, own = { 0: "본인", 1: "배우자", joint: "공동(절반씩)" };
  const one = (k) => money(`property.${k}`, PROP_FIELDS.find((f) => f.key === k), "prop");
  const houseless = !(+pr.housePrice > 0);
  return `<section class="card"><h2>주택</h2>${one("housePrice")}
    <div class="chks">${chk("property.oneHouse", "1세대 1주택입니다")}</div>
    ${nPersons() > 1 ? sel("property.houseOwner", own, "주택 명의") : ""}</section>
  <section class="card"><h2>토지·건물</h2>${one("landPrice")}${nPersons() > 1 ? sel("property.landOwner", own, "토지·건물 명의") : ""}</section>
  <section class="card${houseless ? "" : " off"}"><h2>전월세 <small>무주택 세대만</small></h2>
    ${houseless ? one("deposit") + one("rent") : `<p class="hint">주택 공시가격을 넣었으므로 전월세는 계산에 넣지 않습니다.</p>`}</section>
  <p class="hint pad">재산은 지역가입자의 보험료와 피부양자 자격(과표 5.4억·9억)에만 쓰입니다. 직장가입자의 보험료에는 영향이 없습니다.</p>`;
}
function gauge(g) {
  const pct = Math.min(100, (g.value / g.max) * 100);
  return `<div class="gauge ${g.level}"><div class="g-h"><span>${esc(g.label)}</span><b>${manText(g.value) || "0원"}</b></div>
    <div class="g-bar"><i data-w="${pct.toFixed(1)}"></i>${g.marks.map((m) => `<em data-l="${((m.at / g.max) * 100).toFixed(1)}"><u>${m.label}</u></em>`).join("")}</div>
    <p>${esc(g.msg)}</p></div>`;
}
function viewResult() {
  const r = calc(), t = r.totals;
  const row = (l, v, sub = "") => `<div class="row"><span>${l}${sub ? `<small>${sub}</small>` : ""}</span><b>${v}</b></div>`;
  const persons = r.persons.map((o) => {
    const isLocal = o.effStatus === "local";
    return `<section class="card"><h2>${WHO[o.index]} <small>${STATUS[o.effStatus]}${o.effStatus !== o.status ? " (피부양자 탈락)" : ""}${o.age !== null ? ` · ${o.age}세` : ""}</small></h2>
      ${isLocal ? row("건강보험", "세대 합산", "아래 지역 세대 칸")
        : o.effStatus === "dependent" ? row("건강보험", "0원", "피부양자 — 보험료 없음")
        : row("건강보험료", `월 ${won(o.health)}원`, o.detail.nonsalaryPart ? `보수 ${won(o.detail.salaryPart)} + 보수 외 ${won(o.detail.nonsalaryPart)}` : "보수월액 기준, 본인 부담분") + row("장기요양보험료", `월 ${won(o.ltc)}원`)}
      ${row("국민연금", o.np ? `월 ${won(o.np)}원` : "—", o.npNote)}
      ${row("세금", `연 ${won(o.tax)}원`, o.taxHasBase ? "산출세액 기준(세액공제 전) · 지방소득세 포함" : "과세표준을 넣지 않아 일부만 계산")}
      ${o.taxParts.length > 1 ? `<ul class="parts">${o.taxParts.map((x) => `<li>${esc(x.label)} <b>${won(x.amount)}원</b></li>`).join("")}</ul>` : ""}
      ${o.notes.map((x) => `<p class="note">${esc(x)}</p>`).join("")}
      <h3>문턱</h3>${o.gauges.map(gauge).join("")}</section>`;
  }).join("");
  const L = r.local;
  const local = !L ? "" : `<section class="card"><h2>지역 세대 <small>${L.members.map((i) => WHO[i]).join(" · ")}</small></h2>
    ${row("건강보험료", `월 ${won(L.health)}원`, `소득 ${won(L.income_prem)} + 재산 ${won(L.prop_prem)} (${L.prop_points}점)`)}
    ${row("장기요양보험료", `월 ${won(L.ltc)}원`)}${row("건보에 잡힌 소득", `연 ${manText(L.eval_income) || "0원"}`, "근로·연금은 50%, 금융소득은 1,000만 초과 시 전액")}
    ${row("재산 과표", manText(L.propBase) || "0원", "1억 공제 전")}</section>`;
  return `<section class="card total"><p>${r.year}년 기준 가구 부담 <small>(추정)</small></p><strong>연 ${won(t.annual)}원</strong>
    <div class="t3"><div><span>건보·장기요양</span><b>월 ${won(t.healthMonthly)}</b></div><div><span>국민연금</span><b>월 ${won(t.npMonthly)}</b></div><div><span>세금</span><b>연 ${won(t.taxAnnual)}</b></div></div></section>
    ${r.warnings.map((w) => `<p class="alert">${WHO[w.who]}: ${esc(w.text)}</p>`).join("")}
    ${persons}${local}
    <section class="card flags"><h2>이 계산의 한계</h2><ul>${r.flags.map((f) => `<li>${esc(f)}</li>`).join("")}
      <li>건보료는 실제로는 전전년도·전년도 소득 자료로 매겨집니다(11월에 바뀜). 여기서는 넣은 금액이 그대로 반영된다고 봅니다.</li>
      <li>경감(노인세대 등)·정산·부채 공제는 넣지 않았습니다.</li></ul>
      <p class="disc in">정보 제공·추정치입니다. 실행 전 국민건강보험공단(1577-1000)·국민연금공단(1355)·세무사에게 확인하세요.</p></section>`;
}
function viewSave() {
  const a = splitAssist(E, R, S, S.plan), pc = policyCompare(E, R, S), sw = pc.switches[0];
  const pair = (x) => `본인 ${manText(x.a0) || "0원"} · 배우자 ${manText(x.a1) || "0원"}`;
  let split;
  if (!a) split = `<p class="hint">독신 세대는 나눌 상대가 없습니다. 결과 화면의 문턱(금융소득 1,000만·2,000만)을 넘지 않게 받는 시점을 고르는 것이 방법입니다.</p>`;
  else if (!a.total) split = `<p class="hint">소득 화면에 이자·배당을 넣으면 계산합니다.</p>`;
  else {
    const max = Math.max(...a.rows.map((x) => x.annual)), min = a.best.annual;
    const show = a.rows.filter((x, i) => x === a.best || x === a.current || i % 5 === 0 || i === a.rows.length - 1);
    split = `<p>두 사람의 금융소득 합계 <b>${manText(a.total)}</b>을 누구 명의로 받느냐에 따라 가구 전체 부담(건보·국민연금·세금)이 달라집니다.</p>
    ${a.saving > 0 ? `<div class="win"><span>가장 낮은 배분</span><b>${pair(a.best)}</b><strong>연 ${won(a.saving)}원 줄어듭니다</strong></div>`
      : `<div class="win same"><b>지금 배분이 이미 가장 낮습니다</b><span>${pair(a.current)}</span></div>`}
    <div class="bars">${show.map((x) => `<div class="bar${x === a.best ? " best" : ""}${x === a.current ? " cur" : ""}"><span>본인 ${man1(x.a0)} · 배우자 ${man1(x.a1)}${x === a.current ? " <em>지금</em>" : ""}${x === a.best && a.saving > 0 ? " <em>최저</em>" : ""}</span>
      <i data-w="${max > min ? (20 + ((x.annual - min) / (max - min)) * 80).toFixed(1) : 100}"></i><b>연 ${man1(x.annual)}</b></div>`).join("")}</div>
    ${a.traps.length ? `<h3>함정 — 옮기기 전에</h3><ul class="traps">${a.traps.map((t) => `<li class="${t.level}">${esc(t.text)}</li>`).join("")}</ul>` : ""}
    <div class="grid2"><div class="fld"><label for="plan.yieldPct">옮길 자산의 수익률</label><div class="inp"><input id="plan.yieldPct" data-dec="plan.yieldPct" inputmode="decimal" placeholder="예: 4" value="${esc(S.plan.yieldPct)}"><span>%</span></div></div>
    ${money("plan.prior10y", { key: "prior10y", label: "최근 10년 배우자 증여액", hint: "" }, "")}</div>`;
  }
  return `<section class="card"><h2>부부 소득 배분 어시스트</h2>${split}</section>
  ${viewAccounts()}
  <section class="card"><h2>정책 스위치 <small>미확정 정책</small></h2>
    ${chk("plan.nonsal10", esc(sw.label))}
    ${S.plan.nonsal10 ? `<div class="row"><span>현행(공제 2,000만)</span><b>연 ${won(sw.now)}원</b></div><div class="row"><span>바뀌면(공제 1,000만)</span><b>연 ${won(sw.alt)}원</b></div>
      <p class="${sw.diff > 0 ? "alert" : "note"}">${sw.diff > 0 ? `연 ${won(sw.diff)}원 늘어납니다.` : "이 가구에는 영향이 없습니다."}</p>` : `<p class="hint">켜면 현행과 견줘 보여 줍니다. 다른 화면의 계산은 늘 현행 기준입니다.</p>`}
    <h3>계산에 아직 못 넣은 논의</h3><ul class="where">${pc.infoOnly.map((t) => `<li>${esc(t)}</li>`).join("")}</ul></section>
  <section class="card flags"><h2>이 앱이 제안하지 않는 것</h2><ul>${FORBIDDEN.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>
    <p class="disc in">정보 제공·추정치입니다. 실행 전 공단·세무사에게 확인하세요.</p></section>`;
}
// 계좌별 세금 계산 비교(일반계좌 · ISA · 연금계좌) — 조건에 따른 계산이고 상품 권유가 아니다
function viewAccounts() {
  const c = accountCompare(E, R, S, S.plan), Y = c.empty ? 0 : c.years;
  const signed = (v) => (v < -0.5 ? `−${won(-v)}원` : `${won(v)}원`);
  const form = `${nPersons() > 1 ? sel("plan.accWho", { 0: "본인", 1: "배우자" }, "누구 명의 계좌") : ""}
    ${money("plan.accGain", { key: "accGain", label: "이 돈에서 한 해 생기는 수익", hint: "이자·배당·분배금과, 국내에 상장된 해외·채권·금 ETF의 매매차익. 국내 주식과 국내 주식형 ETF의 매매차익은 세금이 없으니 뺍니다" }, "")}
    <div class="grid2"><div class="fld"><label for="plan.accYears">묶어 둘 수 있는 햇수</label><div class="inp"><input id="plan.accYears" data-num="plan.accYears" inputmode="numeric" maxlength="2" placeholder="3" value="${esc(S.plan.accYears)}"><span>년</span></div></div>
    ${sel("plan.accIsaLow", { "": "자동(근로소득만 있을 때)", n: "일반형 · 비과세 200만", y: "서민형 · 비과세 400만" }, "ISA 종류")}</div>
    <div class="grid2">${money("plan.accPaySaving", { key: "accPaySaving", label: "연금저축에 한 해 넣을 돈", hint: "공제 대상은 600만까지" }, "")}
    ${money("plan.accPayIrp", { key: "accPayIrp", label: "IRP에 한 해 넣을 돈", hint: "연금저축과 합쳐 900만까지" }, "")}</div>
    <div class="grid2">${sel("plan.accCreditLow", { "": "자동(근로소득만 있을 때)", n: "13.2% — 그 밖", y: "16.5% — 총급여 5,500만 · 종합소득 4,500만 이하" }, "세액공제율")}
    ${money("plan.accIsaBal", { key: "accIsaBal", label: "연금계좌로 옮길 ISA 만기 자금", hint: "만기가 된 ISA가 있을 때만" }, "")}</div>`;
  if (c.empty) return `<section class="card"><h2>계좌별 세금 계산 비교 <small>일반계좌 · ISA · 연금계좌</small></h2>
    <p>같은 수익이라도 어느 계좌에서 났는지에 따라 세금과 건보료가 달라집니다. 아래를 넣으면 나란히 계산합니다.</p>${form}
    <p class="disc in">조건에 따른 세금 계산 비교입니다. 어떤 상품을 사거나 팔라는 뜻이 아닙니다. 판단은 본인이 합니다.</p></section>`;
  const rows = c.gain > 0 ? c.rows.map((x) => `<div class="acc${x.key === c.best ? " best" : ""}${x.blocked ? " off" : ""}">
      <div class="row"><span>${esc(x.label)}${x.key === c.best ? " <em class=\"tag\">가장 낮음</em>" : ""}
        <small>${x.blocked ? "조건이 안 맞아 계산에서 뺌" : `세금 ${won(x.tax)}${x.key === "pension" ? "(꺼낼 때)" : ""} · 건보 ${won(x.health)}${x.credit ? ` · 세액공제 −${won(x.credit)}` : ""}`}</small></span>
        <b>${x.blocked ? "—" : signed(x.net)}</b></div>
      <ul class="parts">${x.notes.map((t) => `<li>${esc(t)}</li>`).join("")}</ul></div>`).join("")
    : `<p class="hint">한 해 수익을 넣으면 세 계좌를 나란히 계산합니다.</p>`;
  const pen = c.rows.find((x) => x.key === "pension");
  const creditOnly = c.gain <= 0 && pen.credit > 0 ? `<div class="row"><span>연금계좌 세액공제<small>${c.lowCredit ? "16.5%" : "13.2%"} · 한 해</small></span><b>${won(pen.credit / Y)}원</b></div>` : "";
  const tr = c.transfer ? `<h3>ISA 만기 자금을 연금계좌로 옮기면</h3>
    <div class="win"><span>옮기는 돈 ${manText(c.transfer.amount)} · 공제 대상이 ${won(c.transfer.extraBase)}원 늘어남</span><strong>그해 세액공제 ${won(c.transfer.extraCredit)}원 더</strong></div>
    <ul class="traps">${c.transfer.notes.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>` : "";
  return `<section class="card"><h2>계좌별 세금 계산 비교 <small>일반계좌 · ISA · 연금계좌</small></h2>
    ${form}
    ${c.gain > 0 ? `<h3>${Y}년 동안의 부담 <small>세금 + 건보 − 세액공제 · ${WHO[c.who]} 명의</small></h3>` : ""}${rows}${creditOnly}${tr}
    <h3>이 계산의 한계</h3><ul class="where small">${c.flags.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>
    <p class="disc in">${esc(c.disclaimer)}</p></section>`;
}
function viewPlan() {
  const after = { local: "지역가입자", voluntary: "임의계속가입(36개월)", dependent: "배우자 직장의 피부양자" };
  const inputs = Array.from({ length: nPersons() }, (_, i) => {
    const p = S.persons[i], b = `persons.${i}`, sug = suggestStartAge(p);
    return `<section class="card"><h2>${WHO[i]}의 계획</h2>
      <div class="grid2"><div class="fld"><label for="${b}.pensionStartAge">공적연금 받기 시작하는 나이</label><div class="inp"><input id="${b}.pensionStartAge" data-num="${b}.pensionStartAge" inputmode="numeric" maxlength="2" placeholder="${sug || "직접 입력"}" value="${esc(p.pensionStartAge)}"><span>세</span></div>
        <p class="hint">${sug ? `출생연도로 본 국민연금 개시 나이는 ${sug}세입니다. 조기·연기하면 바꿔 넣으세요.` : "직역연금은 임용일·퇴직연도에 따라 달라 직접 넣습니다(공단 예상연금 조회)."}</p></div>
      ${p.status === "employee" ? sel(`${b}.afterRetire`, after, "퇴직 뒤 건강보험") : "<div></div>"}</div>
      ${money(`${b}.pensionExpected`, { key: "pensionExpected", label: "예상 공적연금(한 해)", hint: "공단의 예상연금 조회 금액 × 12. 둘 다 넣어야 표에 반영됩니다" }, "")}
      <p class="hint">퇴직 예정월: ${p.retireMonth ? esc(p.retireMonth.replace("-", ".")) : "가구 화면에서 넣으면 반영합니다"}</p></section>`;
  }).join("");
  const ros = Array.from({ length: nPersons() }, (_, i) => [i, retireOptions(E, R, S, i)]).filter((x) => x[1]).map(([i, ro]) =>
    `<section class="card"><h2>${WHO[i]} 퇴직 뒤 건강보험 비교 <small>${ro.year}년 기준 · 가구 합계</small></h2>
    ${ro.list.map((x) => `<div class="row"><span>${x.label}${x.key === ro.best ? " <em class=\"tag\">가장 낮음</em>" : ""}${x.failed ? `<small>${esc(x.reason || "요건 불충족")}</small>` : ""}</span><b>${x.failed ? "안 됨" : `월 ${won(x.healthMonthly)}원`}</b></div>`).join("")}
    <p class="note">임의계속가입은 신청기한이 있고(아래 달력), 보수 외 소득이 2,000만을 넘으면 보험료가 더 붙습니다.</p></section>`).join("");
  const rows = timeline(E, R, S);
  const stat = { employee: "직장", dependent: "피부양", local: "지역", voluntary: "임의계속" };
  const table = `<section class="card"><h2>15년 표 <small>2026~2040</small></h2>
    <div class="yr head"><span>연도 · 나이</span><span>건보 월</span><span>연금 월</span><span>합계 연</span></div>
    ${rows.map((x) => `<div class="yr${x.events.length ? " ev" : ""}"><span><b>${x.year}</b> ${x.ages.map((v) => (v === null ? "?" : v)).join("·")}세<small>${x.statuses.map((v) => stat[v]).join("·")}</small></span>
      <span>${man1(x.healthMonthly)}</span><span>${x.npMonthly ? man1(x.npMonthly) : "—"}</span><span>${man1(x.annual)}${x.taxPartial ? "*" : ""}</span>
      ${x.events.length ? `<p>${x.events.map(esc).join(" · ")}</p>` : ""}</div>`).join("")}
    <p class="hint">* 과세표준이 없는 해(퇴직 뒤 등)는 금융·연금·해외주식 세금만 넣었습니다. 2028년부터는 2027년 규칙, 소득·재산은 지금 금액 그대로라고 봅니다.</p></section>`;
  const cal = calendar(S, S.plan.giftDate);
  return `${inputs}${ros}${table}
  <section class="card"><h2>알림 달력</h2><div class="fld"><label for="plan.giftDate">증여한 날 <small>(했거나 할 예정이면)</small></label><input type="date" id="plan.giftDate" data-txt="plan.giftDate" value="${esc(S.plan.giftDate)}"></div>
    ${cal.map((c) => `<div class="cal${c.key ? " key" : ""}"><b>${esc(c.when)}</b><span>${esc(c.text)}</span></div>`).join("")}
    <p class="disc in">정보 제공·추정치입니다. 실행 전 공단·세무사에게 확인하세요.</p></section>`;
}
const VIEWS = { home: viewHome, income: viewIncome, prop: viewProp, result: viewResult, save: viewSave, plan: viewPlan };

function paintBars(root = document) {
  root.querySelectorAll("[data-w]").forEach((el) => { el.style.width = el.dataset.w + "%"; });
  root.querySelectorAll("[data-l]").forEach((el) => { el.style.left = el.dataset.l + "%"; });
}
function paintSum() {
  const t = calc().totals;
  $("#sum").innerHTML = `<div><span>건보·장기요양</span><b>월 ${won(t.healthMonthly)}</b></div><div><span>국민연금</span><b>월 ${won(t.npMonthly)}</b></div><div><span>세금</span><b>연 ${won(t.taxAnnual)}</b></div>`;
}
function render(keepScroll) {
  if (who >= nPersons()) who = 0;
  $("#steps").innerHTML = STEPS.map(([k, t], i) => `<button type="button" data-step="${k}" aria-current="${step === k ? "step" : "false"}"><i>${i + 1}</i>${t}</button>`).join("");
  $("#main").innerHTML = VIEWS[step]();
  const i = STEPS.findIndex((s) => s[0] === step);
  $("#nav").innerHTML = `${i > 0 ? `<button type="button" class="btn sub" data-step="${STEPS[i - 1][0]}">이전</button>` : "<span></span>"}
    ${i < STEPS.length - 1 ? `<button type="button" class="btn" data-step="${STEPS[i + 1][0]}">${["다음", "다음", "결과 보기", "줄이는 방법", "앞으로 15년"][i]}</button>` : `<button type="button" class="btn sub" data-step="home">처음으로</button>`}`;
  paintBars(); paintSum();
  if (!keepScroll) window.scrollTo(0, 0);
}

// ── 자료 가져오기(직접 확인 / AI 비서 요청문) ─────────────────
const sheet = () => $("#sheet");
function openSheet(html) { const d = sheet(); d.innerHTML = html; if (!d.open) d.showModal(); }
const AI_NOTE = `<p class="warn-box">AI 비서(피클 등)에 홈택스·증권사 계정을 맡길지는 본인이 정합니다. 계정을 맡기면 금융·세무 정보가 그 서비스로 넘어갑니다. 비밀번호를 대화창에 적지 마세요.<br>이 앱은 비서와 연결되지 않고, 여기 넣은 숫자를 어디로도 보내지 않습니다. 요청문만 복사해 드립니다.<br>고지서·홈택스 화면을 사진이나 캡처로 비서에 올려도 됩니다. 그 사진은 비서 쪽으로 넘어가니 주민등록번호·계좌번호는 가리고 올리세요. 받은 숫자는 입력 전에 서류와 한 번 맞춰 보세요.</p>`;
function guideSheet(key, scope) {
  const f = (scope === "prop" ? PROP_FIELDS : FIELDS).find((x) => x.key === key);
  const whoName = scope === "prop" ? "우리 가구" : WHO[who];
  const text = askOne(f, whoName, scope === "prop" ? S.year : S.year - 1);
  openSheet(`<div class="sh-h"><h2 id="sheetTitle">${esc(f.label)} — 자료 가져오기</h2><button type="button" class="ghost" data-close>닫기</button></div>
    <h3>① 직접 확인</h3><ul class="where">${f.where.map((w) => `<li>${esc(w)}</li>`).join("")}</ul>
    <h3>② AI 비서에게 맡기기 <small>선택</small></h3>${AI_NOTE}
    <textarea readonly rows="8" id="askText">${esc(text)}</textarea>
    <button type="button" class="btn" data-copy="askText">요청문 복사</button>
    <p class="hint">비서가 알려 준 숫자는 입력칸에 직접 옮겨 적습니다.</p>`);
}
function askAllSheet() {
  const p = S.persons[who];
  const fs = FIELDS.filter((f) => !f.only || f.only === p.status);
  openSheet(`<div class="sh-h"><h2 id="sheetTitle">${WHO[who]} 소득 — AI 비서에게 한꺼번에</h2><button type="button" class="ghost" data-close>닫기</button></div>
    ${AI_NOTE}<h3>① 요청문을 복사해 비서에 붙여 넣기</h3>
    <textarea readonly rows="9" id="askText">${esc(askAll(fs, WHO[who], S.year - 1))}</textarea>
    <button type="button" class="btn" data-copy="askText">요청문 복사</button>
    <h3>② 비서의 답을 여기에 붙여 넣기</h3>
    <textarea rows="7" id="ansText" placeholder="총급여=62,000,000&#10;이자소득=3,100,000&#10;…"></textarea>
    <button type="button" class="btn sub" data-parse>답 읽기</button><div id="parsed"></div>`);
}
function showParsed() {
  const p = S.persons[who];
  const fs = FIELDS.filter((f) => !f.only || f.only === p.status);
  const rows = parseAnswer($("#ansText").value, fs);
  const good = rows.filter((x) => x.value !== null);
  $("#parsed").innerHTML = !rows.length ? `<p class="alert">읽을 수 있는 줄이 없습니다. 「항목=숫자」 형식인지 확인하세요.</p>`
    : `<ul class="parts">${rows.map((x) => `<li>${esc(x.label)} <b>${x.value === null ? "미확인 — 넣지 않음" : won(x.value) + "원"}</b></li>`).join("")}</ul>
      <p class="hint">AI의 답은 틀릴 수 있습니다. 서류의 숫자와 맞는지 본 뒤에 넣으세요.</p>
      ${good.length ? `<button type="button" class="btn" data-fill>확인했습니다 — ${good.length}칸에 넣기</button>` : ""}`;
  sheet()._rows = good;
}
const APP_URL = "https://340patrolman.github.io/hipension-app/"; // 알려 줄 주소. 바꾸면 tools/qr.py 의 URL 도 같이 바꾸고 qr.svg 를 다시 만든다
function settingsSheet() {
  const m = R._meta;
  openSheet(`<div class="sh-h"><h2 id="sheetTitle">설정·출처</h2><button type="button" class="ghost" data-close>닫기</button></div>
    <h3>내 입력값</h3><p>입력값은 이 기기의 브라우저 저장소에만 있습니다. 서버로 보내지 않습니다.</p>
    <label class="chk"><input type="checkbox" id="optSave"${saveOff() ? "" : " checked"}><span>이 기기에 입력값 저장하기</span></label>
    <button type="button" class="btn danger" data-wipe>입력값 전부 지우기</button>
    <h3>이 앱 알려 주기</h3><p>QR 을 찍거나 주소를 열면 이 앱만 따로 열립니다. 주소만 보내고, 내 입력값은 함께 가지 않습니다.</p>
    <div class="share"><img class="share-qr" src="qr.svg" width="168" height="168" alt="앱 주소 QR 코드">
      <div class="share-side"><output class="share-url" data-copyok>${APP_URL}</output>
        <button type="button" class="btn sub" data-copyurl>주소 복사</button><button type="button" class="btn sub" data-share>보내기</button></div></div>
    <h3>기준 연도</h3><div class="seg">${[2026, 2027].map((y) => `<button type="button" data-year="${y}" aria-selected="${S.year === y}">${y}년</button>`).join("")}</div>
    <h3>규칙 기준일·출처</h3><p>규칙 기준일 ${esc(m["기준일"])} · 원문 대조 ${esc(m["원문대조일"] || "—")}</p>
    <ul class="where"><li>건보료율 ${(R.health[S.year].hi_rate * 100).toFixed(2)}% · 재산 점수당 ${R.health[S.year].point_won}원 — 국민건강보험법 시행령 제44조</li>
      <li>재산 점수표 — ${esc(R.property_score_table.source)}</li><li>소득 반영 기준 — ${esc(R.health_misc.income_basis.source)}</li>
      <li>세율 — ${esc(R.tax.brackets_source)}</li><li>국민연금 상·하한 — ${esc(R.pension_misc.np_limits_source)}</li></ul>
    <p class="hint">등급: ${esc(m["등급"])}</p>`);
}

// ── 이벤트 ──────────────────────────────────────────────────
document.addEventListener("input", (e) => {
  const t = e.target;
  if (t.dataset.money) {
    const neg = t.dataset.money.endsWith("taxBase") && t.value.trim().startsWith("-");
    const digits = t.value.replace(/[^\d]/g, "");
    const v = digits === "" ? "" : (neg ? -1 : 1) * parseInt(digits, 10);
    setPath(t.dataset.money, v); t.value = v === "" ? "" : won(v);
    const m = document.querySelector(`[data-man="${t.dataset.money}"]`); if (m) m.textContent = manText(+v);
  } else if (t.dataset.num) { t.value = t.value.replace(/[^\d]/g, ""); setPath(t.dataset.num, t.value); }
  else if (t.dataset.dec) { t.value = t.value.replace(/[^\d.]/g, ""); setPath(t.dataset.dec, t.value); }
  else if (t.dataset.txt) setPath(t.dataset.txt, t.value);
  else return;
  save(); paintSum();
});
document.addEventListener("change", (e) => {
  const t = e.target;
  if (t.dataset.sel) { setPath(t.dataset.sel, t.value); S.kind = S.kind && t.dataset.sel.endsWith("status") ? "" : S.kind; }
  else if (t.dataset.chk) setPath(t.dataset.chk, t.checked);
  else if ((t.dataset.money || t.dataset.num || t.dataset.dec || t.dataset.txt) && (step === "save" || step === "plan")) { /* 값은 input 에서 이미 반영 — 계산 결과만 다시 그린다 */ }
  else if (t.id === "optSave") { if (t.checked) { localStorage.removeItem(KEY_OFF); save(); } else { localStorage.setItem(KEY_OFF, "1"); localStorage.removeItem(KEY); } return; }
  else return;
  save(); render(true);
});
document.addEventListener("click", async (e) => {
  const t = e.target.closest("button"); if (!t) return;
  const d = t.dataset;
  if (d.step) { step = d.step; render(); }
  else if (d.who) { who = +d.who; render(true); }
  else if (d.kind) {
    S.kind = d.kind; S.type = d.kind === "single" ? "single" : "couple";
    S.persons[0].status = "employee"; S.persons[1].status = d.kind === "one" ? "dependent" : "employee";
    save(); render(true);
  }
  else if (d.guide) guideSheet(d.guide, d.scope);
  else if (d.askall) askAllSheet();
  else if ("close" in d) sheet().close();
  else if (d.copy) {
    const ta = $("#" + d.copy);
    try { await navigator.clipboard.writeText(ta.value); } catch (err) { ta.select(); document.execCommand("copy"); }
    t.textContent = "복사했습니다";
  }
  else if ("parse" in d) showParsed();
  else if ("fill" in d) { for (const x of sheet()._rows || []) S.persons[who][x.key] = x.value; save(); sheet().close(); render(true); }
  else if ("wipe" in d) {
    if (!confirm("입력값을 전부 지웁니다. 되돌릴 수 없습니다.")) return;
    localStorage.removeItem(KEY); S = emptyState(); S.kind = ""; S.plan = { ...PLAN0 }; step = "home"; sheet().close(); render();
  }
  else if (d.year) { S.year = +d.year; save(); settingsSheet(); render(true); }
  else if (t.id === "btnSettings") settingsSheet();
  else if ("copyurl" in d) {
    try { await navigator.clipboard.writeText(APP_URL); t.textContent = "복사했습니다"; }
    catch (err) { console.warn(err); t.textContent = "복사하지 못했습니다 — 주소를 길게 눌러 복사"; }
  }
  else if ("share" in d) {
    const url = APP_URL; // 주소만 보낸다. 입력값은 싣지 않는다
    try { if (navigator.share) await navigator.share({ title: "과다납부방지", text: "건보료·국민연금·세금을 가구 단위로 계산해 봅니다", url }); else { await navigator.clipboard.writeText(url); t.textContent = "주소를 복사했습니다"; } }
    catch (err) { if (err.name !== "AbortError") { console.warn(err); t.textContent = "공유하지 못했습니다"; } }
  }
});
sheet().addEventListener("click", (e) => { if (e.target === sheet()) sheet().close(); });

// ── 시작 ────────────────────────────────────────────────────
async function start() {
  try {
    const res = await fetch("./rules/rules_2026_2027.json");
    if (!res.ok) throw new Error("규칙 파일 응답 " + res.status);
    R = await res.json(); E = makeEngine(R);
  } catch (err) {
    console.error(err);
    $("#main").innerHTML = `<p class="alert">규칙 파일을 읽지 못했습니다. 한 번은 인터넷에 연결된 상태로 열어야 합니다. (${esc(err.message)})</p>`;
    return;
  }
  S = load() || Object.assign(emptyState(), { kind: "" });
  S.plan = { ...PLAN0, ...S.plan };
  render();
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
    navigator.serviceWorker.register("./sw.js").catch((err) => console.warn("오프라인 저장을 켜지 못했습니다", err));
  }
}
start();
