"use strict";
const $ = (id) => document.getElementById(id),
  val = (id) => $(id).value.trim();
let rows = [],
  filtered = [],
  page = 0,
  batch = 0,
  controller,
  query,
  more = false,
  total,
  warning;
const fmt = (n) =>
  n == null
    ? "—"
    : Number(n).toLocaleString("en-US", { maximumFractionDigits: 12 });
const dailyDate = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Tehran",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const persian = new Intl.DateTimeFormat("fa-IR-u-ca-persian-nu-latn", {
  timeZone: "Asia/Tehran",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const clock = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Tehran",
  hourCycle: "h23",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});
function fa(s) {
  return !s || s === "—" ? "—" : persian.format(new Date(s + "T12:00:00Z"));
}
function dates(day) {
  const block = el("span", day);
  block.dir = "ltr";
  block.className = "dates";
  block.append(el("small", fa(day)));
  return block;
}
function tick() {
  let now = new Date();
  $("today").replaceChildren(dates(dailyDate.format(now)));
  $("clock").textContent = clock.format(now);
}
tick();
setInterval(tick, 1000);
let modelData = [],
  dayData = [];
function norm(r) {
  const t = r.tokens || {},
    c = r.cost || {},
    time = Date.parse(r.requested_at || r.created_at);
  const when = isNaN(time) ? "—" : dailyDate.format(time),
    day = r.created_at ? dailyDate.format(new Date(r.created_at)) : when;
  return {
    day,
    dayFa: fa(day),
    id: r.id || r.transaction_id,
    model: r.model || "—",
    time,
    when,
    whenFa: fa(when),
    hour: isNaN(time) ? "—" : clock.format(time),
    provider: r.provider,
    input: t.prompt ?? t.input,
    output: t.completion ?? t.output,
    total: t.total,
    cached: t.cached,
    reasoning: t.reasoning,
    ip: r.ip_address,
    unit: c.unit,
    paid: c.paid_irt,
    grant: c.paid_grant_irt,
    source: c.source,
    status: r.status_code,
    suffix: r.api_key_suffix || r.project_key_masked,
    settlement: r.settlement_status,
  };
}
function el(tag, txt) {
  let e = document.createElement(tag);
  e.textContent = txt ?? "—";
  return e;
}
function msg(s, w = false) {
  $("msg").textContent = s;
  $("msg").className = w ? "warn" : "";
}
function models() {
  $("suffix").replaceChildren(new Option("همهٔ کلیدها", ""));
  for (let s of new Set(rows.map((r) => r.suffix).filter(Boolean)))
    $("suffix").add(new Option("انتهای کلید " + s, s));
  const last = val("model");
  $("model").replaceChildren(new Option("همهٔ مدل‌ها", ""));
  for (let m of new Set(rows.map((r) => r.model)))
    $("model").add(new Option(m, m));
  $("model").value = last;
  if ($("model").selectedIndex < 0) $("model").selectedIndex = 0;
}
const fields = {
  when: "شروع میلادی",
  whenFa: "شروع شمسی",
  hour: "ساعت تهران",
  model: "مدل",
  provider: "ارائه‌دهنده",
  input: "توکن ورودی",
  output: "توکن خروجی",
  total: "کل توکن",
  cached: "کش",
  reasoning: "استدلال",
  unit: "هزینه (UNIT)",
  paid: "پرداخت نقدی (تومان)",
  grant: "اعتبار (تومان)",
  source: "منبع پرداخت",
  settlement: "تسویه",
  status: "کد وضعیت",
  day: "ثبت هزینه میلادی (تهران)",
  dayFa: "ثبت هزینه شمسی (تهران)",
  ip: "آی‌پی درخواست",
  suffix: "کلید",
  id: "شناسه درخواست",
};
function detail(r) {
  $("info").replaceChildren();
  for (const [k, name] of Object.entries(fields)) {
    if (k === "whenFa" || k === "dayFa") continue;
    let div = document.createElement("div"),
      v = ["when", "day"].includes(k) ? dates(r[k]) : el("bdi", r[k]);
    v.dir = "ltr";
    div.append(
      el(
        "span",
        k === "when" ? "تاریخ شروع" : k === "day" ? "تاریخ ثبت هزینه" : name,
      ),
      v,
    );
    $("info").append(div);
  }
  $("detail").showModal();
}
function exact(list, key) {
  const nums = list.map((r) =>
    String(r[key]).replace(
      /^(-?)(\d+)(?:\.(\d+))?[eE]([+-]?\d+)$/,
      (_, sign, a, b = "", e) => {
        const digits = a + b,
          index = a.length + Number(e);
        if (Math.abs(index) > 100) return "invalid";
        return (
          sign +
          (index <= 0
            ? "0." + "0".repeat(-index) + digits
            : index >= digits.length
              ? digits.padEnd(index, "0")
              : digits.slice(0, index) + "." + digits.slice(index))
        );
      },
    ),
  );
  const scale = Math.max(
    0,
    ...Array.from(new Set(nums.map((s) => s.split(".")[1]?.length || 0))),
  );
  const factor = 10n ** BigInt(scale);
  let n = 0n;
  for (const s of nums) {
    if (!/^-?\d+(\.\d+)?$/.test(s)) return "نامعتبر";
    const [whole, part = ""] = s.replace("-", "").split(".");
    n +=
      (s.startsWith("-") ? -1n : 1n) *
      (BigInt(whole) * factor + BigInt(part.padEnd(scale, "0")));
  }
  const sign = n < 0n ? "-" : "";
  if (n < 0n) n = -n;
  const tail = (n % factor).toString().padStart(scale, "0").replace(/0+$/, "");
  return sign + (n / factor).toLocaleString("en-US") + (tail ? "." + tail : "");
}
function render() {
  const s = val("search").toLowerCase(),
    m = val("model"),
    k = val("order");
  filtered = rows
    .filter(
      (r) =>
        (!val("suffix") || val("suffix") === r.suffix) &&
        (!m || m === r.model) &&
        [r.model, r.id, r.suffix, r.provider, r.ip]
          .join(" ")
          .toLowerCase()
          .includes(s),
    )
    .sort((a, b) => (b[k] ?? -1) - (a[k] ?? -1));
  page = 0;
  $("count").textContent = fmt(filtered.length);
  let missing = [];
  for (let [id, key] of [
    ["tokens", "total"],
    ["cost", "unit"],
    ["paid", "paid"],
    ...["grant", "input", "output", "cached", "reasoning"].map((k) => [k, k]),
  ]) {
    let list = filtered.filter((r) => r[key] != null && isFinite(r[key]));
    $(id).textContent = list.length ? exact(list, key) : "—";
    if (list.length < filtered.length)
      missing.push(
        fields[key] + " برای " + fmt(filtered.length - list.length) + " ردیف",
      );
  }
  $("note").textContent = missing.length
    ? "دادهٔ ناموجود در جمع لحاظ نشده است؛ " + missing.join("، ")
    : "";
  const byDay = new Map(),
    byModel = new Map();
  for (const r of filtered) {
    for (const [map, key] of [
      [byDay, r.day],
      [byModel, r.model],
    ]) {
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(r);
    }
  }
  const cash = Number($("paid").textContent.replaceAll(",", ""));
  function summary([name, g]) {
    const item = { name, count: g.length };
    for (let key of [
      "total",
      "input",
      "output",
      "cached",
      "reasoning",
      "paid",
      "grant",
      "unit",
    ])
      item[key] = g.every((r) => r[key] != null)
        ? exact(g, key).replaceAll(",", "")
        : null;
    item.combined =
      item.paid != null && item.grant != null
        ? exact([{ v: item.paid }, { v: item.grant }], "v").replaceAll(",", "")
        : null;
    item.share =
      item.paid != null && cash > 0
        ? ((100 * Number(item.paid)) / cash).toFixed(2)
        : null;
    return item;
  }
  modelData = [...byModel]
    .map(summary)
    .sort((a, b) => Number(b.paid) - Number(a.paid));
  dayData = [...byDay]
    .map(summary)
    .sort((a, b) => b.name.localeCompare(a.name));
  $("modelRows").replaceChildren();
  $("days").replaceChildren();
  $("bars").replaceChildren();
  $("trend").replaceChildren();
  const max = Math.max(1, ...dayData.map((i) => Number(i.paid)));
  for (const item of modelData) {
    const tr = el("tr", ""),
      td = el("td", ""),
      button = el("button", item.name);
    button.className = "link";
    button.onclick = () => {
      $("model").value = item.name;
      render();
      $("requests").scrollIntoView({ behavior: "smooth" });
    };
    td.append(button);
    tr.append(td);
    for (const v of [
      fmt(item.paid),
      fmt(item.grant),
      fmt(item.combined),
      item.share == null ? "—" : item.share + "%",
      fmt(item.count),
      fmt(item.total),
      fmt(item.unit),
    ])
      tr.append(el("td", v));
    $("modelRows").append(tr);
    const bar = el("div", ""),
      rail = el("div", ""),
      ink = el("i", "");
    bar.className = "bar";
    ink.style.width = (item.share || 0) + "%";
    rail.append(ink);
    bar.append(
      el("bdi", item.name),
      el(
        "bdi",
        fmt(item.paid) +
          "  ·  " +
          (item.share == null ? "—" : item.share + "%"),
      ),
      rail,
    );
    $("bars").append(bar);
  }
  for (const item of dayData) {
    const tr = el("tr", ""),
      td = el("td", "");
    td.append(dates(item.name));
    tr.append(td);
    for (const key of ["paid", "grant", "combined", "count", "total", "unit"])
      tr.append(el("td", fmt(item[key])));
    $("days").append(tr);
    const col = el("div", ""),
      ink = el("i", "");
    ink.style.height = (Number(item.paid) / max) * 138 + "px";
    col.append(el("bdi", fmt(item.paid)), ink, dates(item.name));
    $("trend").append(col);
  }
  for (const id of ["csv", "modelCSV", "dayCSV"])
    $(id).disabled = !filtered.length;
  $("report").hidden = !rows.length;
  $("intro").hidden = !!rows.length;
  if (rows.length && !filtered.length)
    $("note").textContent = "ردیفی با این فیلترها پیدا نشد.";
  table();
}
function table() {
  $("body").replaceChildren();
  for (let r of filtered.slice(page * 25, page * 25 + 25)) {
    const tr = el("tr", "");
    let dayCell = el("td", "");
    dayCell.append(dates(r.when));
    tr.append(dayCell);
    for (let v of [
      r.hour,
      r.model,
      ...[r.paid, r.grant, r.input, r.output, r.total, r.unit].map(fmt),
      r.status,
    ])
      tr.append(el("td", v));
    let cell = el("td", ""),
      btn = el("button", "جزئیات");
    cell.append(btn);
    tr.append(cell);
    tr.onclick = () => detail(r);
    $("body").append(tr);
  }
  if (!filtered.length) {
    let td = el("td", "ردیفی برای نمایش نیست");
    td.colSpan = 11;
    td.style.textAlign = "center";
    let tr = el("tr", "");
    tr.append(td);
    $("body").append(tr);
  }
  $("page").textContent = filtered.length
    ? fmt(page * 25 + 1) +
      " تا " +
      fmt(Math.min(filtered.length, (page + 1) * 25)) +
      " از " +
      fmt(filtered.length)
    : "۰";
  $("prev").disabled = !page;
  $("next").disabled = (page + 1) * 25 >= filtered.length;
}
function reset() {
  controller?.abort();
  controller = null;
  rows = [];
  batch = 0;
  more = false;
  warning = null;
  query = null;
  $("search").value = $("model").value = "";
  $("order").value = "time";
  $("go").disabled = false;
  $("stop").hidden = true;
  $("period").textContent = $("balance").textContent = "";
  for (let field of ["from", "to"])
    $(field + "Fa").textContent = val(field) ? fa(val(field)) : "";
  $("info").replaceChildren();
  models();
  render();
  msg("برای دریافت گزارش، کلید و بازه را انتخاب کن.");
}
$("clear").onclick = () => {
  $("keyId").value = $("key").value = $("project").value = "";
  reset();
};
$("mode").onchange = () => {
  $("projectBox").hidden = val("mode") !== "project";
  $("keyLabel").textContent =
    val("mode") === "personal"
      ? "کلید شخصی API"
      : "کلید مدیریتی با مجوز خواندن تراکنش‌ها";
  $("key").value = "";
  reset();
};
$("hours").onchange = () => {
  $("fromBox").hidden = $("toBox").hidden = !!val("hours");
  reset();
};
for (let id of ["from", "to", "key", "project", "keyId"]) $(id).oninput = reset;
for (let id of ["search", "model", "order", "suffix"]) $(id).oninput = render;
$("prev").onclick = () => {
  page--;
  table();
};
$("next").onclick = () => {
  page++;
  table();
};
$("close").onclick = () => $("detail").close();
$("resetFilters").onclick = () => {
  $("suffix").value = $("model").value = $("search").value = "";
  render();
};
async function load(fresh) {
  if (fresh) {
    reset();
    if (!val("key")) return msg("کلید API را وارد کن.", true);
    if (val("mode") === "personal" && val("key").startsWith("aa-proj-"))
      return msg(
        "کلید پروژه برای حساب شخصی قابل استفاده نیست. کلید شخصی یا مدیریتی لازم است.",
        true,
      );
    if (val("mode") === "project" && !val("project").startsWith("proj_"))
      return msg("شناسهٔ پروژه را وارد کن.", true);
    if (
      !val("hours") &&
      (!val("from") || !val("to") || val("from") > val("to"))
    )
      return msg("بازهٔ تاریخ را کامل و به ترتیب وارد کن.", true);
    if (
      val("keyId") &&
      !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(val("keyId"))
    )
      return msg("شناسهٔ کلید باید UUID باشد.", true);
    query = {
      api_key_id: val("keyId"),
      mode: val("mode"),
      hours: val("hours"),
      start_date: val("from"),
      end_date: val("to"),
      project: val("project"),
    };
  }
  const token = (controller = new AbortController());
  $("go").disabled = true;
  $("stop").hidden = false;
  const seen = new Set(),
    pending = [];
  let shifted = false;
  const range = val("hours")
    ? $("hours").selectedOptions[0].text
    : "بازهٔ انتخابی به وقت تهران";
  $("period").textContent =
    "مصرف " +
    range +
    (query.api_key_id ? " • کلید منتخب" : " • تمام کلیدهای حساب یا پروژه");
  try {
    do {
      msg(
        "در حال بررسی صفحهٔ " +
          fmt(batch + 1) +
          " • " +
          fmt(pending.length) +
          " درخواست دریافت شده؛ جمع نهایی پس از تکمیل نمایش داده می‌شود.",
      );
      let data;
      for (let attempt = 0; ; attempt++) {
        const res = await fetch("/report", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...query, key: val("key"), page: batch + 1 }),
          signal: token.signal,
        });
        if (controller !== token) return;
        if (res.ok) {
          data = await res.json();
          if (!data.warning || attempt >= 2) break;
        } else if (![429, 502, 503, 504].includes(res.status) || attempt >= 2)
          throw Error(res.status);
        msg("تلاش مجدد برای دریافت صفحهٔ " + fmt(batch + 1) + " …");
        await new Promise((resolve) =>
          setTimeout(
            resolve,
            (res.status === 429 || data?.warning === 429 ? 31000 : 1500) *
              (attempt + 1),
          ),
        );
        if (controller !== token) return;
      }
      if (controller !== token) return;
      if (!batch && query.mode === "personal")
        $("balance").textContent =
          "ماندهٔ نقدی کل حساب هنگام دریافت • " +
          (data.balance == null ? "نامشخص" : fmt(data.balance) + " تومان");
      let added = 0;
      for (let item of data.rows) {
        const row = norm(item);
        if (!row.id) throw Error("missing");
        if (!seen.has(row.id)) {
          seen.add(row.id);
          pending.push(row);
          added++;
        }
      }
      if (added !== data.rows.length) shifted = true;
      if (!added && (data.more || data.rows.length)) throw Error("repeat");
      batch++;
      more = data.more;
      total = data.total;
      warning = data.warning || warning;
    } while (more);
    if (total != null && pending.length !== Number(total))
      throw Error("missing");
    rows = query.hours
      ? pending
      : pending.filter(
          (r) => r.day >= query.start_date && r.day <= query.end_date,
        );
    models();
    render();
    if (!rows.length) return msg("در بازهٔ انتخابی تراکنشی ثبت نشده است.");
    const incomplete =
      warning ||
      rows.some(
        (r) =>
          r.unit == null ||
          r.paid == null ||
          r.grant == null ||
          r.total == null,
      );
    msg(
      (shifted
        ? "هنگام دریافت، ترتیب صفحه‌ها تغییر کرد. ردیف تکراری حذف شد؛ برای تطبیق دوباره تازه‌سازی کن. "
        : "") +
        fmt(rows.length) +
        " درخواست در " +
        fmt(batch) +
        " صفحه • " +
        (incomplete
          ? "بعضی هزینه‌ها یا توکن‌ها کامل نیستند. برای تکمیل دوباره تلاش کن."
          : "پایان دریافت گزارش"),
      !!incomplete || shifted,
    );
  } catch (e) {
    if (controller !== token) return;
    rows = [];
    models();
    render();
    msg(
      "گزارش کامل نشد. " +
        ({
          400: "کلید، شناسه یا تاریخ را بررسی کن.",
          401: "کلید معتبر نیست یا منقضی شده.",
          403: "مجوز خواندن تراکنش‌ها یا نوع حساب را بررسی کن.",
          422: "بازهٔ کوتاه‌تری انتخاب کن و شناسه را بررسی کن.",
          429: "محدودیت تعداد درخواست. کمی بعد دوباره تلاش کن.",
          missing: "تعداد یا شناسه‌ها کامل نیست. دوباره تلاش کن.",
          repeat: "صفحهٔ تکراری دریافت شد. گزارش را تازه کن.",
        }[e.message] ||
          "ارتباط با سرویس برقرار نشد. اینترنت و اجرای Start.cmd را بررسی کن."),
      true,
    );
  } finally {
    if (controller === token) {
      $("go").disabled = false;
      $("stop").hidden = true;
    }
  }
}
$("go").onclick = () => load(true);
$("stop").onclick = () => {
  reset();
  msg("دریافت متوقف شد. گزارش ناقص نمایش داده نمی‌شود.", true);
};
$("key").onkeydown = (e) => {
  if (e.key === "Enter" && !$("go").disabled) load(true);
};
function download(name, columns, data) {
  const quote = (x) => {
    let s = String(x ?? "");
    return (
      '"' + (/^\s*[=+\-@]/.test(s) ? "'" : "") + s.replaceAll('"', '""') + '"'
    );
  };
  const csv = [
    Object.values(columns),
    ...data.map((r) => Object.keys(columns).map((k) => r[k])),
  ]
    .map((row) => row.map(quote).join(","))
    .join("\r\n");
  let a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }),
  );
  a.download = "AvalAI-" + name + ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
const totals = {
  paid: "کسر نقدی (تومان)",
  grant: "بسته و هدیه (تومان)",
  combined: "مجموع مصرف (تومان)",
  count: "درخواست",
  total: "کل توکن",
  input: "ورودی",
  output: "خروجی",
  cached: "کش",
  reasoning: "استدلال",
  unit: "UNIT",
};
$("csv").onclick = () => download("requests", fields, filtered);
$("dayCSV").onclick = () =>
  download(
    "daily",
    { name: "روز میلادی (تهران)", jalali: "روز شمسی (تهران)", ...totals },
    dayData.map((r) => ({ ...r, jalali: fa(r.name) })),
  );
$("modelCSV").onclick = () =>
  download(
    "models",
    { name: "مدل", ...totals, share: "درصد کسر نقدی" },
    modelData,
  );
window.addEventListener("pagehide", () => $("clear").click());
reset();
