/* =========================================================
   منصة القمة التعليمية — تطبيق الواجهة
   ========================================================= */
(function () {
  "use strict";

  const cfg = window.QIMMA_CONFIG;
  const sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  });

  const view = document.getElementById("view");
  const topbar = document.getElementById("topbar");
  const footer = document.getElementById("footer");
  const toastEl = document.getElementById("toast");
  const pharaohEl = document.getElementById("pharaoh");

  let session = null;
  let profile = null;
  let grades = [];

  const FALLBACK_GRADES = [
    { slug: "g4", name: "الصف الرابع الابتدائي", sort_order: 1 },
    { slug: "g5", name: "الصف الخامس الابتدائي", sort_order: 2 },
    { slug: "g6", name: "الصف السادس الابتدائي", sort_order: 3 },
    { slug: "p1", name: "الصف الأول الإعدادي", sort_order: 4 },
    { slug: "p2", name: "الصف الثاني الإعدادي", sort_order: 5 },
    { slug: "p3", name: "الصف الثالث الإعدادي", sort_order: 6 },
  ];

  /* ---------------- helpers ---------------- */
  const esc = (s) =>
    String(s == null ? "" : s).replace(/[&<>"']/g, (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])
    );

  const gradeName = (id) => (grades.find((g) => g.id === id) || {}).name || "";
  const gradeIndex = (id) => {
    const i = grades.findIndex((g) => g.id === id);
    return i < 0 ? "" : i + 1;
  };

  let toastTimer = null;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add("is-on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("is-on"), 3200);
  }

  function go(path, replace) {
    if (replace) history.replaceState({}, "", path);
    else history.pushState({}, "", path);
    render();
    window.scrollTo(0, 0);
  }

  function fmtSize(bytes) {
    const n = Number(bytes || 0);
    if (!n) return "";
    if (n < 1024 * 1024) return Math.max(1, Math.round(n / 1024)) + " ك.ب";
    return (n / (1024 * 1024)).toFixed(1) + " م.ب";
  }

  function ytId(url) {
    const m = String(url || "").match(/(?:youtu\.be\/|[?&]v=|embed\/|shorts\/|live\/)([A-Za-z0-9_-]{11})/);
    return m ? m[1] : null;
  }

  function fileUrl(path) {
    if (!path) return "";
    if (/^https?:\/\//.test(path)) return path;
    return sb.storage.from(cfg.bucket).getPublicUrl(path).data.publicUrl;
  }

  /* ---------------- auth ---------------- */
  async function refreshAuth() {
    const { data } = await sb.auth.getSession();
    session = (data && data.session) || null;
    profile = null;
    if (session) await ensureProfile();
  }

  async function ensureProfile() {
    const user = session.user;
    const { data, error } = await sb
      .from("profiles")
      .select("id,full_name,grade_id,role")
      .eq("id", user.id)
      .maybeSingle();
    if (data) {
      profile = data;
      return profile;
    }
    const md = user.user_metadata || {};
    const row = {
      id: user.id,
      full_name: md.full_name || String(user.email || "").split("@")[0],
      grade_id: md.grade_id || null,
    };
    const ins = await sb.from("profiles").insert(row).select("id,full_name,grade_id,role").maybeSingle();
    profile = ins.data || Object.assign({ role: "student" }, row);
    if (ins.error && ins.error.code !== "23505") console.warn("profile", ins.error.message);
    return profile;
  }

  async function loadGrades() {
    const { data } = await sb.from("grades").select("id,slug,name,sort_order").order("sort_order");
    grades = data && data.length ? data : FALLBACK_GRADES.map((g, i) => Object.assign({ id: g.slug }, g, { sort_order: i + 1 }));
  }

  const isAdmin = () => !!(profile && profile.role === "admin");

  /* ---------------- chrome ---------------- */
  function renderTopbar() {
    const path = location.pathname;
    const nav = [];
    if (!session) {
      nav.push(`<a class="topbar__link" href="/#grades" data-link>الصفوف</a>`);
      nav.push(`<a class="topbar__link" href="/login" data-link>دخول</a>`);
      nav.push(`<a class="btn btn--primary btn--sm" href="/signup" data-link>اعمل حساب</a>`);
    } else {
      nav.push(`<a class="topbar__link ${path === "/dashboard" ? "is-active" : ""}" href="/dashboard" data-link>دروسي</a>`);
      if (isAdmin()) nav.push(`<a class="topbar__link ${path.startsWith("/admin") ? "is-active" : ""}" href="/admin" data-link>لوحة الإدارة</a>`);
      nav.push(`<button class="topbar__link" data-logout>خروج</button>`);
    }
    topbar.innerHTML = `<div class="wrap topbar__in">
      <a class="brand" href="/" data-link>
        <img src="/mark.svg" alt="">
        <span class="brand__txt">
          <span class="brand__name">${esc(cfg.siteName)}</span>
          <span class="brand__sub">${esc(cfg.subjectName)} · ${esc(cfg.teacherName)}</span>
        </span>
      </a>
      <nav class="topbar__nav">${nav.join("")}</nav>
    </div>`;
    const out = topbar.querySelector("[data-logout]");
    if (out)
      out.addEventListener("click", async () => {
        await sb.auth.signOut();
        session = null;
        profile = null;
        toast("تم الخروج، مستنيينك ترجع");
        go("/");
      });
  }

  function renderFooter() {
    footer.innerHTML = `<div class="wrap footer__in">
      <span><b>${esc(cfg.siteName)}</b> — ${esc(cfg.subjectName)} مع ${esc(cfg.teacherName)}</span>
      <span>${esc(cfg.gradesLine)}</span>
    </div>`;
  }

  /* ---------------- pharaoh ---------------- */
  const PHARAOH_SVG = `<svg class="pharaoh__art" viewBox="0 0 88 108" role="img" aria-label="توت">
    <defs>
      <pattern id="nemes" width="9" height="9" patternUnits="userSpaceOnUse">
        <rect width="9" height="9" fill="#16645F"></rect>
        <rect width="4.5" height="9" fill="#C08B33"></rect>
      </pattern>
    </defs>
    <g class="ph-body">
      <path d="M10 106c1-17 15-29 34-29s33 12 34 29z" fill="#16645F"></path>
      <path d="M10 106c1-17 15-29 34-29s33 12 34 29z" fill="none" stroke="#0D4643" stroke-width="1.6"></path>
      <path d="M25 80h38l-5 10c-9 4-19 4-28 0z" fill="#C08B33"></path>
      <path d="M27 85h34" stroke="#8A6220" stroke-width="1.1"></path>
      <path d="M12 52c0-23 14-40 32-40s32 17 32 40v9c0 5-3 8-8 8h-6V46H26v23h-6c-5 0-8-3-8-8z" fill="url(#nemes)"></path>
      <path d="M14 50h60" stroke="#F5E7C9" stroke-width="2.4" opacity=".55"></path>
      <path d="M26 46h36v20c0 11-8 18-18 18s-18-7-18-18z" fill="#E7B07C"></path>
      <ellipse cx="24" cy="58" rx="3.4" ry="5" fill="#E0A470"></ellipse>
      <ellipse cx="64" cy="58" rx="3.4" ry="5" fill="#E0A470"></ellipse>
      <g class="ph-eyes">
        <ellipse cx="37" cy="56" rx="3.6" ry="3.1" fill="#241E17"></ellipse>
        <ellipse cx="51" cy="56" rx="3.6" ry="3.1" fill="#241E17"></ellipse>
        <circle cx="38.2" cy="54.8" r="1.1" fill="#fff"></circle>
        <circle cx="52.2" cy="54.8" r="1.1" fill="#fff"></circle>
      </g>
      <path d="M32 50c3-2.2 7-2.2 10 0M46 50c3-2.2 7-2.2 10 0" stroke="#3A2B1C" stroke-width="1.5" fill="none" stroke-linecap="round"></path>
      <path d="M39 67c3 3.2 7 3.2 10 0" stroke="#8A3D1E" stroke-width="1.9" fill="none" stroke-linecap="round"></path>
      <path d="M41 73h6l-1.2 10c-.9 2.2-2.7 2.2-3.6 0z" fill="#0D4643"></path>
      <circle cx="44" cy="31" r="3.4" fill="#C08B33"></circle>
      <circle cx="44" cy="31" r="1.4" fill="#8A6220"></circle>
    </g>
  </svg>`;

  const LINES = {
    hello: ["أهلاً بيك! أنا توت، هوريك كل حاجة هنا", "نوّرت منصة القمة 🌾"],
    hover: [
      "الدرس ده حلو، دوس عليه",
      "افتح الدرس وشوف الشرح",
      "لو محتاج المذكرة، هتلاقيها جوه الدرس",
    ],
    lesson: ["ركّز في الفيديو، أنا قاعد هنا لو احتجتني"],
    end: ["برافو! خلصت الدرس، ذاكر الملفات كمان 👏", "كمّل كده وانت هتوصل للقمة"],
    empty: ["المستر لسه بيرفع دروس صفك، استنى شوية وارجع"],
    returned: ["رجعت تاني؟ كمّل من حيث ما وقفت"],
    file: ["الملف ده هيفيدك في المراجعة"],
  };
  const used = new Set();
  let lastSay = 0;
  let bubbleTimer = null;
  let bubbleEl = null;

  function say(kind, force) {
    if (!pharaohEl.classList.contains("is-on")) return;
    const now = Date.now();
    if (!force && now - lastSay < 9000) return;
    const pool = (LINES[kind] || []).filter((l) => !used.has(l));
    if (!pool.length) return;
    const line = pool[Math.floor(Math.random() * pool.length)];
    used.add(line);
    lastSay = now;
    if (!bubbleEl) {
      bubbleEl = document.createElement("div");
      bubbleEl.className = "bubble";
      pharaohEl.appendChild(bubbleEl);
    }
    bubbleEl.textContent = line;
    requestAnimationFrame(() => bubbleEl.classList.add("is-visible"));
    clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(() => bubbleEl.classList.remove("is-visible"), 5200);
  }

  function mountPharaoh(on) {
    if (!on) {
      pharaohEl.classList.remove("is-on");
      pharaohEl.innerHTML = "";
      bubbleEl = null;
      return;
    }
    if (!pharaohEl.dataset.ready) {
      pharaohEl.innerHTML = PHARAOH_SVG;
      pharaohEl.dataset.ready = "1";
      pharaohEl.querySelector(".pharaoh__art").addEventListener("click", () => say("hello", true));
    }
    pharaohEl.classList.add("is-on");
  }

  /* ---------------- landing ---------------- */
  function atlasArt() {
    return `<svg viewBox="0 0 480 380" role="img" aria-label="خريطة المنهج">
      <defs>
        <linearGradient id="paperG" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#FFFDF8"></stop><stop offset="1" stop-color="#F0E2C6"></stop>
        </linearGradient>
        <linearGradient id="nileG" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stop-color="#0D4643"></stop><stop offset="1" stop-color="#2E8B84"></stop>
        </linearGradient>
      </defs>
      <rect x="0" y="0" width="480" height="380" fill="url(#paperG)"></rect>
      <g stroke="#A98A57" stroke-opacity=".18" stroke-width="1">
        <path d="M0 60h480M0 130h480M0 200h480M0 270h480M0 340h480" stroke-dasharray="3 7"></path>
        <path d="M60 0v380M140 0v380M220 0v380M300 0v380M380 0v380" stroke-dasharray="3 7"></path>
      </g>
      <g fill="none" stroke="#8C7A4E" stroke-opacity=".42" stroke-width="1.1">
        <path d="M-10 300c50-38 92-8 132-44s92-30 128 6 66 44 110 26"></path>
        <path d="M-10 320c50-38 92-8 132-44s92-30 128 6 66 44 110 26"></path>
        <path d="M-10 340c50-38 92-8 132-44s92-30 128 6 66 44 110 26"></path>
        <path d="M-10 360c50-38 92-8 132-44s92-30 128 6 66 44 110 26"></path>
      </g>
      <g fill="none" stroke="#8C7A4E" stroke-opacity=".3" stroke-width="1.1">
        <path d="M330 30c30-6 52 14 46 40s-40 34-56 16-6-50 10-56"></path>
        <path d="M336 24c36-8 64 16 56 50s-50 40-70 18-8-60 14-68"></path>
      </g>
      <path d="M246 372c14-40 6-70 18-104s-14-58 4-92 34-44 40-78" fill="none" stroke="url(#nileG)" stroke-width="11" stroke-linecap="round"></path>
      <path d="M308 98c-14-18-30-30-46-38M308 98c4-24 12-42 26-56M308 98c18-14 34-22 52-24" fill="none" stroke="url(#nileG)" stroke-width="7" stroke-linecap="round"></path>
      <g transform="translate(392,92)">
        <circle r="34" fill="none" stroke="#B4552F" stroke-opacity=".55" stroke-width="1.4"></circle>
        <circle r="24" fill="none" stroke="#B4552F" stroke-opacity=".3" stroke-width="1"></circle>
        <path d="M0-40 7-8 40 0 7 8 0 40-7 8-40 0-7-8z" fill="#B4552F" fill-opacity=".82"></path>
        <path d="M0-40 0 40M-40 0 40 0" stroke="#FFFDF8" stroke-width="1.2" stroke-opacity=".75"></path>
        <circle r="4.5" fill="#FFFDF8"></circle>
      </g>
      <g font-family="IBM Plex Sans Arabic, sans-serif" fill="#5C5041">
        <text x="196" y="230" font-size="13" text-anchor="end" fill="#0D4643">النيل</text>
        <text x="330" y="52" font-size="12" text-anchor="middle" fill="#0D4643">الدلتا</text>
      </g>
      <g transform="translate(26,28)">
        <rect width="164" height="104" rx="10" fill="#FFFDF8" fill-opacity=".86" stroke="#C9B48D"></rect>
        <text x="148" y="26" font-size="12.5" text-anchor="end" fill="#241E17" font-family="Amiri, serif" font-weight="700">مفتاح المنهج</text>
        <g font-size="10.5" fill="#5C5041" font-family="IBM Plex Sans Arabic, sans-serif" text-anchor="end">
          <text x="148" y="48">مادة واحدة: دراسات اجتماعية</text>
          <text x="148" y="68">ست صفوف: ٣ ابتدائي + ٣ إعدادي</text>
          <text x="148" y="88">كل درس: فيديو + مذكرة وملفات</text>
        </g>
      </g>
    </svg>`;
  }

  function landing() {
    mountPharaoh(true);
    const chips = grades
      .map((g) => `<a class="chip" href="/signup?grade=${esc(g.slug)}" data-link>${esc(g.name)}</a>`)
      .join("");
    const cards = grades
      .map(
        (g, i) => `<a class="grade-card" href="/signup?grade=${esc(g.slug)}" data-link>
          <span class="grade-card__mark">${i + 1}</span>
          <span class="grade-card__txt">
            <span class="grade-card__name">${esc(g.name)}</span>
            <span class="grade-card__hint">دروس ${esc(cfg.subjectName)}</span>
          </span>
        </a>`
      )
      .join("");

    const dedication = (cfg.dedication || "").trim();
    view.innerHTML = `
      ${dedication ? `<div class="dedication"><p class="dedication__text">${esc(dedication)}</p></div>` : ""}
      <section class="hero"><div class="wrap hero__grid">
        <div>
          <span class="eyebrow">${esc(cfg.subjectName)} · ${esc(cfg.gradesLine)}</span>
          <h1>${esc(cfg.siteName)}</h1>
          <p class="hero__teacher">مع <b>${esc(cfg.teacherName)}</b></p>
          <p class="hero__lead">${esc(cfg.tagline)}</p>
          <div class="hero__cta">
            <a class="btn btn--primary" href="/signup" data-link>اعمل حساب وابدأ</a>
            <a class="btn btn--ghost" href="/login" data-link>عندي حساب</a>
          </div>
          <div class="hero__grades">${chips}</div>
        </div>
        <figure class="atlas">
          <div class="atlas__frame">${atlasArt()}</div>
          <figcaption>خريطة المنهج — صف واحد لكل طالب، ومحتواه لوحده</figcaption>
        </figure>
      </div></section>

      <section class="section"><div class="wrap">
        <div class="section__head">
          <h2>إزاي المنصة بتشتغل</h2><span class="rule"></span>
          <p>ثلاث خطوات وتبدأ</p>
        </div>
        <div class="steps">
          <div class="step"><h3>اعمل حسابك واختار صفك</h3><p>بإيميلك وكلمة سر، وتختار صفك مرة واحدة. بعدها مش هتشوف غير محتوى صفك.</p></div>
          <div class="step"><h3>افتح درسك</h3><p>كل درس فيه شرح بالفيديو، وتحته وصف قصير يقولك هناخد إيه في الدرس.</p></div>
          <div class="step"><h3>نزّل المذكرة وراجع</h3><p>ملفات الدرس (مذكرات وملخصات) بتفضل معاك على الموقع تراجعها قبل الامتحان.</p></div>
        </div>
      </div></section>

      <section class="section" id="grades"><div class="wrap">
        <div class="section__head">
          <h2>اختار صفك</h2><span class="rule"></span>
          <p>ست صفوف، مادة واحدة</p>
        </div>
        <div class="grades">${cards}</div>
      </div></section>

      <section class="section"><div class="wrap">
        <div class="band">
          <blockquote>«الدراسات الاجتماعية مش حفظ… دي حكاية بلدك. لما تفهمها، هتحبها.»</blockquote>
          <p>— ${esc(cfg.teacherName)}</p>
        </div>
      </div></section>`;
  }

  /* ---------------- auth views ---------------- */
  function authShell(title, sub, inner) {
    return `<div class="auth"><div class="wrap">
      <div class="card">
        <img class="auth__mark" src="/mark.svg" alt="">
        <h1>${title}</h1>
        <p class="auth__sub">${sub}</p>
        ${inner}
      </div>
    </div></div>`;
  }

  function loginView() {
    mountPharaoh(false);
    const next = new URLSearchParams(location.search).get("next") || "";
    view.innerHTML = authShell(
      "تسجيل الدخول",
      "ادخل بإيميلك وكلمة السر",
      `<form id="loginForm" novalidate>
        <div id="loginErr"></div>
        <div class="field"><label for="li-email">الإيميل</label>
          <input id="li-email" type="email" name="email" autocomplete="email" required placeholder="name@example.com"></div>
        <div class="field"><label for="li-pass">كلمة السر</label>
          <input id="li-pass" type="password" name="password" autocomplete="current-password" required placeholder="••••••••"></div>
        <button class="btn btn--primary btn--block" type="submit">دخول</button>
        <p class="form-note">معندكش حساب؟ <a href="/signup" data-link>اعمل حساب جديد</a></p>
      </form>`
    );
    const form = document.getElementById("loginForm");
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = form.querySelector("button[type=submit]");
      const errBox = document.getElementById("loginErr");
      errBox.innerHTML = "";
      btn.disabled = true;
      btn.textContent = "بيدخل…";
      const { data, error } = await sb.auth.signInWithPassword({
        email: form.email.value.trim(),
        password: form.password.value,
      });
      btn.disabled = false;
      btn.textContent = "دخول";
      if (error) {
        errBox.innerHTML = `<div class="alert">الإيميل أو كلمة السر مش مظبوطين. جرّب تاني.</div>`;
        return;
      }
      session = data.session;
      await ensureProfile();
      toast("أهلاً بيك " + ((profile && profile.full_name) || ""));
      go(next || (isAdmin() ? "/admin" : "/dashboard"), true);
    });
  }

  function signupView() {
    mountPharaoh(true);
    const preset = new URLSearchParams(location.search).get("grade") || "";
    const opts = grades
      .map((g) => `<option value="${esc(g.id)}" ${g.slug === preset ? "selected" : ""}>${esc(g.name)}</option>`)
      .join("");
    view.innerHTML = authShell(
      "حساب جديد",
      "اختار صفك وهتلاقي دروسك جاهزة",
      `<form id="signupForm" novalidate>
        <div id="signupErr"></div>
        <div class="field"><label for="su-name">اسمك</label>
          <input id="su-name" type="text" name="full_name" autocomplete="name" required placeholder="اكتب اسمك زي المدرسة"></div>
        <div class="field"><label for="su-grade">صفك</label>
          <select id="su-grade" name="grade_id" required>${opts}</select></div>
        <div class="field"><label for="su-email">الإيميل</label>
          <input id="su-email" type="email" name="email" autocomplete="email" required placeholder="name@example.com"></div>
        <div class="field"><label for="su-pass">كلمة السر <span class="hint">٦ حروف أو أكتر</span></label>
          <input id="su-pass" type="password" name="password" autocomplete="new-password" minlength="6" required placeholder="••••••••"></div>
        <button class="btn btn--primary btn--block" type="submit">إنشاء الحساب</button>
        <p class="form-note">عندك حساب؟ <a href="/login" data-link>ادخل من هنا</a></p>
      </form>`
    );
    const form = document.getElementById("signupForm");
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = form.querySelector("button[type=submit]");
      const errBox = document.getElementById("signupErr");
      errBox.innerHTML = "";
      const full_name = form.full_name.value.trim();
      const grade_id = form.grade_id.value;
      const email = form.email.value.trim();
      const password = form.password.value;
      if (!full_name || !grade_id || !email || password.length < 6) {
        errBox.innerHTML = `<div class="alert">كمّل البيانات، وكلمة السر ٦ حروف على الأقل.</div>`;
        return;
      }
      btn.disabled = true;
      btn.textContent = "بنسجّل…";
      const { data, error } = await sb.auth.signUp({
        email,
        password,
        options: { data: { full_name, grade_id } },
      });
      btn.disabled = false;
      btn.textContent = "إنشاء الحساب";
      if (error) {
        const m = /already/i.test(error.message)
          ? "الإيميل ده متسجل قبل كده. جرّب تدخل."
          : "حصلت مشكلة في التسجيل، جرّب تاني.";
        errBox.innerHTML = `<div class="alert">${m}</div>`;
        return;
      }
      if (!data.session) {
        errBox.innerHTML = `<div class="alert">الحساب اتعمل. ادخل من صفحة الدخول.</div>`;
        return;
      }
      session = data.session;
      await ensureProfile();
      if (profile && !profile.grade_id) {
        await sb.from("profiles").update({ grade_id }).eq("id", profile.id);
        profile.grade_id = grade_id;
      }
      toast("تم إنشاء الحساب، أهلاً بيك");
      go("/dashboard", true);
    });
  }

  /* ---------------- student ---------------- */
  async function dashboardView() {
    mountPharaoh(true);
    const gradeId = profile && profile.grade_id;
    const name = (profile && profile.full_name) || "";
    view.innerHTML = `<div class="page"><div class="wrap">
      <div class="page__head">
        <div>
          <h1>أهلاً ${esc(name.split(" ")[0] || "")}</h1>
          <p>${gradeId ? esc(gradeName(gradeId)) : "اختار صفك من إعدادات حسابك"}</p>
        </div>
        <span class="badge">${esc(cfg.subjectName)}</span>
      </div>
      <div id="lessonsBox"><p class="row__sub">بنجيب دروسك…</p></div>
    </div></div>`;

    if (!gradeId) {
      document.getElementById("lessonsBox").innerHTML = `<div class="empty">
        <h3>محتاج تحدد صفك</h3>
        <p>اختار صفك عشان نعرض لك دروسه.</p>
        <p style="margin-top:1rem"><a class="btn btn--primary" href="/signup" data-link>اختار صفك</a></p>
      </div>`;
      return;
    }

    const { data: lessons, error } = await sb
      .from("lessons")
      .select("id,title,description,video_url,video_path,sort_order,lesson_files(id)")
      .eq("grade_id", gradeId)
      .eq("is_published", true)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true });

    const box = document.getElementById("lessonsBox");
    if (error) {
      box.innerHTML = `<div class="alert">حصلت مشكلة في تحميل الدروس. حدّث الصفحة وجرّب تاني.</div>`;
      return;
    }
    if (!lessons || !lessons.length) {
      box.innerHTML = `<div class="empty">
        <svg class="empty__art" viewBox="0 0 88 108">${PHARAOH_SVG.replace(/^<svg[^>]*>|<\/svg>$/g, "")}</svg>
        <h3>لسه مفيش دروس لصفك</h3>
        <p>${esc(cfg.teacherName)} لسه بيرفع دروس ${esc(gradeName(gradeId))}. أول ما تنزل هتلاقيها هنا على طول.</p>
      </div>`;
      say("empty", true);
      return;
    }

    box.innerHTML = `<div class="lessons">${lessons
      .map((l, i) => {
        const files = (l.lesson_files || []).length;
        const hasVideo = !!(l.video_url || l.video_path);
        return `<a class="lesson-card" href="/lesson/${esc(l.id)}" data-link data-lesson>
          <span class="lesson-card__num">${i + 1}</span>
          <h3>${esc(l.title)}</h3>
          <p>${esc(l.description || "درس جديد من " + cfg.subjectName)}</p>
          <span class="lesson-card__meta">
            ${hasVideo ? `<span class="badge badge--nile">فيديو</span>` : ""}
            ${files ? `<span class="badge">${files} ملف</span>` : ""}
          </span>
        </a>`;
      })
      .join("")}</div>`;

    const cards = box.querySelectorAll("[data-lesson]");
    cards.forEach((c) =>
      c.addEventListener("mouseenter", () => say("hover"), { passive: true })
    );
    if (sessionStorage.getItem("qimma_seen")) say("returned", true);
    else sessionStorage.setItem("qimma_seen", "1");
  }

  async function lessonView(id) {
    mountPharaoh(true);
    view.innerHTML = `<div class="page"><div class="wrap"><p class="row__sub">بنجيب الدرس…</p></div></div>`;
    const { data: lesson, error } = await sb
      .from("lessons")
      .select("id,title,description,video_url,video_path,grade_id,is_published,lesson_files(id,name,storage_path,mime_type,byte_size)")
      .eq("id", id)
      .maybeSingle();

    if (error || !lesson) {
      view.innerHTML = `<div class="page"><div class="wrap"><div class="empty">
        <h3>الدرس مش موجود</h3><p>يمكن الرابط قديم أو الدرس اتشال.</p>
        <p style="margin-top:1rem"><a class="btn btn--ghost" href="/dashboard" data-link>ارجع لدروسي</a></p>
      </div></div></div>`;
      return;
    }

    const yid = ytId(lesson.video_url);
    let videoHtml = "";
    if (yid) {
      videoHtml = `<div class="video"><iframe src="https://www.youtube-nocookie.com/embed/${esc(yid)}?rel=0" title="${esc(lesson.title)}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen loading="lazy"></iframe></div>`;
    } else if (lesson.video_path) {
      videoHtml = `<div class="video"><video controls preload="metadata" src="${esc(fileUrl(lesson.video_path))}"></video></div>`;
    } else if (lesson.video_url) {
      videoHtml = `<div class="video video--empty">الفيديو مش متاح حاليًا</div>`;
    }

    const files = lesson.lesson_files || [];
    const filesHtml = files.length
      ? `<h2 style="font-family:var(--display);font-size:1.25rem;margin:1.6rem 0 .7rem">ملفات الدرس</h2>
         <div class="files">${files
           .map(
             (f) => `<a class="file" href="${esc(fileUrl(f.storage_path))}" target="_blank" rel="noopener" data-file>
               <span class="file__icon">${esc((f.name.split(".").pop() || "ملف").toUpperCase().slice(0, 4))}</span>
               <span class="file__name">${esc(f.name)}</span>
               <span class="file__size" style="margin-inline-start:auto">${esc(fmtSize(f.byte_size))}</span>
             </a>`
           )
           .join("")}</div>`
      : "";

    view.innerHTML = `<div class="page"><div class="wrap" style="max-width:820px">
      <a class="back" href="/dashboard" data-link>← رجوع لدروسي</a>
      <div class="lesson-head">
        <span class="badge badge--nile">${esc(gradeName(lesson.grade_id))}</span>
        <h1>${esc(lesson.title)}</h1>
        <p>${esc(lesson.description || "")}</p>
      </div>
      ${videoHtml}
      ${filesHtml}
      <div class="done-row">
        <button class="btn btn--terra" id="doneBtn">خلصت الدرس</button>
        <span class="row__sub">علّم عليه عشان تعرف وصلت فين</span>
      </div>
      <div id="endSentinel" style="height:1px"></div>
    </div></div>`;

    setTimeout(() => say("lesson", true), 2500);
    const done = document.getElementById("doneBtn");
    done.addEventListener("click", () => {
      done.disabled = true;
      done.textContent = "تمام، برافو 👏";
      say("end", true);
      try {
        const doneList = JSON.parse(localStorage.getItem("qimma_done") || "[]");
        if (!doneList.includes(lesson.id)) doneList.push(lesson.id);
        localStorage.setItem("qimma_done", JSON.stringify(doneList));
      } catch (e) {}
    });
    view.querySelectorAll("[data-file]").forEach((a) => a.addEventListener("click", () => say("file")));
    const sentinel = document.getElementById("endSentinel");
    if ("IntersectionObserver" in window && sentinel) {
      const io = new IntersectionObserver((entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          say("end");
          io.disconnect();
        }
      });
      io.observe(sentinel);
    }
  }

  /* ---------------- admin ---------------- */
  function adminTabs(active) {
    const tabs = [
      ["/admin", "نظرة عامة"],
      ["/admin/lessons", "الدروس"],
      ["/admin/lessons/new", "إضافة درس"],
      ["/admin/students", "الطلبة"],
    ];
    return `<nav class="tabs">${tabs
      .map(
        ([href, label]) =>
          `<a class="tab ${href === active ? "is-active" : ""}" href="${href}" data-link>${label}</a>`
      )
      .join("")}</nav>`;
  }

  function adminGate() {
    mountPharaoh(false);
    view.innerHTML = `<div class="page admin"><div class="wrap" style="max-width:560px">
      <div class="card">
        <h1 style="font-family:var(--display);margin:0 0 .3rem">لوحة الإدارة</h1>
        <p class="auth__sub" style="text-align:start">الحساب ده مش حساب مدرس. لو انت المستر، دخّل كود المدرس اللي معاك.</p>
        <div id="gateErr"></div>
        <form id="gateForm">
          <div class="field"><label for="gate-code">كود المدرس</label>
            <input id="gate-code" type="text" placeholder="qimma-…" autocomplete="off"></div>
          <button class="btn btn--primary btn--block" type="submit">تفعيل حساب المدرس</button>
        </form>
        <p class="form-note"><a href="/dashboard" data-link>رجوع لدروسي</a></p>
      </div>
    </div></div>`;
    const form = document.getElementById("gateForm");
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const code = form.querySelector("#gate-code").value.trim();
      const { data, error } = await sb.rpc("claim_admin", { code });
      if (error) {
        document.getElementById("gateErr").innerHTML = `<div class="alert">مش قادر أتحقق من الكود دلوقتي.</div>`;
        return;
      }
      if (data === true) {
        await ensureProfile();
        toast("تمام، بقيت مدرس");
        go("/admin", true);
      } else {
        document.getElementById("gateErr").innerHTML = `<div class="alert">الكود مش صح.</div>`;
      }
    });
  }

  async function adminView() {
    if (!isAdmin()) return adminGate();
    mountPharaoh(false);
    view.innerHTML = `<div class="page admin"><div class="wrap">
      ${adminTabs("/admin")}
      <div class="page__head"><div><h1>لوحة الإدارة</h1><p>${esc(cfg.siteName)} — ${esc(cfg.subjectName)}</p></div>
        <a class="btn btn--primary btn--sm" href="/admin/lessons/new" data-link>+ درس جديد</a></div>
      <div class="stats" id="stats"><div class="stat"><div class="stat__n">…</div><div class="stat__l">بيتحمّل</div></div></div>
      <div class="panel"><h2>آخر الدروس</h2><div id="recent"><p class="row__sub">…</p></div></div>
    </div></div>`;

    const [lessonsRes, studentsRes] = await Promise.all([
      sb.from("lessons").select("id,title,grade_id,is_published,created_at", { count: "exact" }).order("created_at", { ascending: false }),
      sb.from("profiles").select("id", { count: "exact", head: true }).eq("role", "student"),
    ]);
    const lessons = lessonsRes.data || [];
    const published = lessons.filter((l) => l.is_published).length;
    document.getElementById("stats").innerHTML = `
      <div class="stat"><div class="stat__n">${lessons.length}</div><div class="stat__l">إجمالي الدروس</div></div>
      <div class="stat"><div class="stat__n">${published}</div><div class="stat__l">دروس منشورة</div></div>
      <div class="stat"><div class="stat__n">${studentsRes.count || 0}</div><div class="stat__l">طالب مسجل</div></div>
      <div class="stat"><div class="stat__n">${grades.length}</div><div class="stat__l">صفوف</div></div>`;

    const recent = document.getElementById("recent");
    recent.innerHTML = lessons.length
      ? lessons
          .slice(0, 6)
          .map(
            (l) => `<div class="row"><div class="row__main">
              <div class="row__title">${esc(l.title)}</div>
              <div class="row__sub">${esc(gradeName(l.grade_id))}</div></div>
              <span class="badge ${l.is_published ? "badge--nile" : "badge--muted"}">${l.is_published ? "منشور" : "مخفي"}</span>
              <div class="row__actions"><a class="btn btn--quiet btn--sm" href="/admin/lessons/${esc(l.id)}" data-link>تعديل</a></div>
            </div>`
          )
          .join("")
      : `<div class="empty" style="padding:1.6rem"><h3>ابدأ بأول درس</h3><p>لسه مفيش دروس على المنصة. اضغط «درس جديد» وابدأ ترفع الشرح.</p></div>`;
  }

  async function adminLessons() {
    if (!isAdmin()) return adminGate();
    mountPharaoh(false);
    view.innerHTML = `<div class="page admin"><div class="wrap">
      ${adminTabs("/admin/lessons")}
      <div class="page__head"><div><h1>الدروس</h1><p>كل صف و دروسه</p></div>
        <a class="btn btn--primary btn--sm" href="/admin/lessons/new" data-link>+ درس جديد</a></div>
      <div id="list"><p class="row__sub">…</p></div>
    </div></div>`;

    const { data: lessons } = await sb
      .from("lessons")
      .select("id,title,description,grade_id,is_published,sort_order,created_at,lesson_files(id)")
      .order("grade_id")
      .order("sort_order");
    const list = document.getElementById("list");
    if (!lessons || !lessons.length) {
      list.innerHTML = `<div class="empty"><h3>مفيش دروس لسه</h3><p>ابدأ بإضافة أول درس، واختار الصف اللي هيظهر فيه.</p>
        <p style="margin-top:1rem"><a class="btn btn--primary" href="/admin/lessons/new" data-link>إضافة درس</a></p></div>`;
      return;
    }
    const byGrade = {};
    lessons.forEach((l) => {
      (byGrade[l.grade_id] = byGrade[l.grade_id] || []).push(l);
    });
    list.innerHTML = grades
      .filter((g) => byGrade[g.id])
      .map(
        (g) => `<div class="panel"><h2>${esc(g.name)}</h2>${byGrade[g.id]
          .map(
            (l) => `<div class="row" data-lesson-row="${esc(l.id)}">
              <div class="row__main">
                <div class="row__title">${esc(l.title)}</div>
                <div class="row__sub">${(l.lesson_files || []).length} ملف · ${l.is_published ? "منشور" : "مخفي"}</div>
              </div>
              <span class="badge ${l.is_published ? "badge--nile" : "badge--muted"}">${l.is_published ? "منشور" : "مخفي"}</span>
              <div class="row__actions">
                <a class="btn btn--quiet btn--sm" href="/admin/lessons/${esc(l.id)}" data-link>تعديل</a>
                <button class="btn btn--quiet btn--sm" data-toggle="${esc(l.id)}" data-pub="${l.is_published ? "1" : "0"}">${l.is_published ? "إخفاء" : "نشر"}</button>
                <button class="btn btn--danger btn--sm" data-del="${esc(l.id)}">حذف</button>
              </div>
            </div>`
          )
          .join("")}</div>`
      )
      .join("");

    list.querySelectorAll("[data-toggle]").forEach((b) =>
      b.addEventListener("click", async () => {
        b.disabled = true;
        const id = b.dataset.toggle;
        const next = b.dataset.pub !== "1";
        const { error } = await sb.from("lessons").update({ is_published: next, updated_at: new Date().toISOString() }).eq("id", id);
        if (error) toast("مش قادر أعدّل، جرّب تاني");
        else toast(next ? "الدرس اتنشر" : "الدرس اتخفي");
        adminLessons();
      })
    );
    list.querySelectorAll("[data-del]").forEach((b) =>
      b.addEventListener("click", async () => {
        if (!confirm("متأكد إنك عايز تحذف الدرس ده؟ مش هيرجع.")) return;
        b.disabled = true;
        const id = b.dataset.del;
        const { data: files } = await sb.from("lesson_files").select("storage_path").eq("lesson_id", id);
        const { error } = await sb.from("lessons").delete().eq("id", id);
        if (error) {
          toast("مش قادر أحذف، جرّب تاني");
          return;
        }
        if (files && files.length) {
          await sb.storage.from(cfg.bucket).remove(files.map((f) => f.storage_path));
        }
        toast("الدرس اتحذف");
        adminLessons();
      })
    );
  }

  async function adminLessonForm(id) {
    if (!isAdmin()) return adminGate();
    mountPharaoh(false);
    let lesson = null;
    let files = [];
    if (id) {
      const { data } = await sb
        .from("lessons")
        .select("id,title,description,video_url,video_path,grade_id,is_published,sort_order,lesson_files(id,name,storage_path,byte_size)")
        .eq("id", id)
        .maybeSingle();
      lesson = data;
      files = (data && data.lesson_files) || [];
    }
    const gradeOpts = grades
      .map(
        (g) =>
          `<option value="${esc(g.id)}" ${lesson && lesson.grade_id === g.id ? "selected" : ""}>${esc(g.name)}</option>`
      )
      .join("");

    view.innerHTML = `<div class="page admin"><div class="wrap" style="max-width:760px">
      ${adminTabs(id ? "/admin/lessons" : "/admin/lessons/new")}
      <div class="page__head"><div><h1>${id ? "تعديل درس" : "درس جديد"}</h1>
        <p>${id ? "عدّل البيانات أو ارفع ملفات إضافية" : "اكتب بيانات الدرس وارفع الشرح والملفات"}</p></div></div>
      <form id="lessonForm" class="card">
        <div id="formErr"></div>
        <div class="field"><label for="ls-grade">الصف</label><select id="ls-grade" required>${gradeOpts}</select></div>
        <div class="field"><label for="ls-title">عنوان الدرس</label>
          <input id="ls-title" type="text" required value="${esc(lesson ? lesson.title : "")}" placeholder="مثال: موقع مصر وأهميته"></div>
        <div class="field"><label for="ls-desc">وصف قصير</label>
          <textarea id="ls-desc" placeholder="سطرين يقولوا للطالب هياخد إيه في الدرس">${esc(lesson ? lesson.description || "" : "")}</textarea></div>
        <div class="field"><label for="ls-video">لينك فيديو يوتيوب <span class="hint">اختياري</span></label>
          <input id="ls-video" type="url" value="${esc(lesson ? lesson.video_url || "" : "")}" placeholder="https://youtube.com/watch?v=…"></div>
        <div class="grid-2">
          <div class="field"><label>أو ارفع فيديو من جهازك</label>
            <div class="upload-box"><input id="ls-videofile" type="file" accept="video/*"></div>
            ${lesson && lesson.video_path ? `<p class="row__sub" style="margin:.4rem 0 0">فيه فيديو مرفوع بالفعل — لو رفعت غيره هيتبدل.</p>` : ""}</div>
          <div class="field"><label>ملفات الدرس (PDF / صور / مذكرات)</label>
            <div class="upload-box"><input id="ls-files" type="file" multiple></div></div>
        </div>
        ${files.length ? `<div class="field"><label>الملفات المرفوعة</label>
          <div class="files">${files
            .map(
              (f) => `<div class="file"><span class="file__icon">${esc((f.name.split(".").pop() || "ملف").toUpperCase().slice(0, 4))}</span>
                <span class="file__name">${esc(f.name)}</span>
                <span class="file__size" style="margin-inline-start:auto">${esc(fmtSize(f.byte_size))}</span>
                <button type="button" class="btn btn--danger btn--sm" data-rmfile="${esc(f.id)}" data-path="${esc(f.storage_path)}">حذف</button></div>`
            )
            .join("")}</div></div>` : ""}
        <label class="checkline" style="margin:.4rem 0 1.1rem">
          <input type="checkbox" id="ls-pub" ${lesson && lesson.is_published ? "checked" : ""}> انشر الدرس للطلبة على طول
        </label>
        <div style="display:flex;gap:.6rem;flex-wrap:wrap">
          <button class="btn btn--primary" type="submit" id="saveBtn">${id ? "حفظ التعديلات" : "إضافة الدرس"}</button>
          <a class="btn btn--ghost" href="/admin/lessons" data-link>رجوع</a>
        </div>
        <p class="row__sub" id="upStatus" style="margin:.8rem 0 0"></p>
      </form>
    </div></div>`;

    view.querySelectorAll("[data-rmfile]").forEach((b) =>
      b.addEventListener("click", async () => {
        b.disabled = true;
        await sb.storage.from(cfg.bucket).remove([b.dataset.path]);
        await sb.from("lesson_files").delete().eq("id", b.dataset.rmfile);
        toast("الملف اتحذف");
        adminLessonForm(id);
      })
    );

    const form = document.getElementById("lessonForm");
    const status = document.getElementById("upStatus");
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = document.getElementById("saveBtn");
      btn.disabled = true;
      const grade_id = document.getElementById("ls-grade").value;
      const title = document.getElementById("ls-title").value.trim();
      const description = document.getElementById("ls-desc").value.trim();
      const video_url = document.getElementById("ls-video").value.trim();
      const is_published = document.getElementById("ls-pub").checked;
      if (!title) {
        document.getElementById("formErr").innerHTML = `<div class="alert">اكتب عنوان الدرس.</div>`;
        btn.disabled = false;
        return;
      }
      status.textContent = "بنحفظ…";
      let lessonId = id;
      const payload = { grade_id, title, description, video_url, is_published, updated_at: new Date().toISOString() };
      if (id) {
        const { error } = await sb.from("lessons").update(payload).eq("id", id);
        if (error) {
          document.getElementById("formErr").innerHTML = `<div class="alert">مش قادر أحفظ: ${esc(error.message)}</div>`;
          btn.disabled = false;
          return;
        }
      } else {
        const { data, error } = await sb.from("lessons").insert(payload).select("id").maybeSingle();
        if (error || !data) {
          document.getElementById("formErr").innerHTML = `<div class="alert">مش قادر أضيف الدرس: ${esc(error ? error.message : "")}</div>`;
          btn.disabled = false;
          return;
        }
        lessonId = data.id;
      }

      const vf = document.getElementById("ls-videofile").files[0];
      const fl = Array.from(document.getElementById("ls-files").files || []);
      const total = (vf ? 1 : 0) + fl.length;
      let done = 0;
      const bump = () => {
        done++;
        status.textContent = `بنرفع ${done} من ${total}…`;
      };
      if (vf) {
        bump();
        const path = `${grade_id}/${lessonId}/video-${Date.now()}-${vf.name.replace(/[^\w.\-]+/g, "_")}`;
        const up = await sb.storage.from(cfg.bucket).upload(path, vf, { cacheControl: "3600", upsert: true });
        if (!up.error) await sb.from("lessons").update({ video_path: path }).eq("id", lessonId);
        else toast("فشل رفع الفيديو");
      }
      for (const f of fl) {
        bump();
        const path = `${grade_id}/${lessonId}/${Date.now()}-${f.name.replace(/[^\w.\-]+/g, "_")}`;
        const up = await sb.storage.from(cfg.bucket).upload(path, f, { cacheControl: "3600" });
        if (up.error) {
          toast("فشل رفع " + f.name);
          continue;
        }
        await sb.from("lesson_files").insert({
          lesson_id: lessonId,
          name: f.name,
          storage_path: path,
          mime_type: f.type || null,
          byte_size: f.size || null,
        });
      }
      toast(id ? "التعديلات اتحفظت" : "الدرس اتضاف");
      go("/admin/lessons", true);
    });
  }

  async function adminStudents() {
    if (!isAdmin()) return adminGate();
    mountPharaoh(false);
    view.innerHTML = `<div class="page admin"><div class="wrap">
      ${adminTabs("/admin/students")}
      <div class="page__head"><div><h1>الطلبة</h1><p>تقدر تنقل الطالب لصف تاني لو اترقى</p></div></div>
      <div class="panel" id="studentsBox"><p class="row__sub">…</p></div>
    </div></div>`;
    const { data: students } = await sb
      .from("profiles")
      .select("id,full_name,grade_id,role,created_at")
      .order("created_at", { ascending: false });
    const box = document.getElementById("studentsBox");
    if (!students || !students.length) {
      box.innerHTML = `<div class="empty"><h3>لسه مفيش طلبة</h3><p>أول ما الطلبة يعملوا حسابات هتظهر هنا، وتقدر تنقل أي طالب لصفه الجديد.</p></div>`;
      return;
    }
    box.innerHTML = `<table class="table"><thead><tr><th>الاسم</th><th>الصف</th><th>النوع</th></tr></thead><tbody>
      ${students
        .map(
          (s) => `<tr><td>${esc(s.full_name || "بدون اسم")}</td>
            <td><select data-student="${esc(s.id)}">
              <option value="">بدون صف</option>
              ${grades.map((g) => `<option value="${esc(g.id)}" ${s.grade_id === g.id ? "selected" : ""}>${esc(g.name)}</option>`).join("")}
            </select></td>
            <td>${s.role === "admin" ? '<span class="badge">مدرس</span>' : '<span class="badge badge--muted">طالب</span>'}</td></tr>`
        )
        .join("")}
    </tbody></table>`;
    box.querySelectorAll("[data-student]").forEach((sel) =>
      sel.addEventListener("change", async () => {
        const { error } = await sb
          .from("profiles")
          .update({ grade_id: sel.value || null })
          .eq("id", sel.dataset.student);
        toast(error ? "مش قادر أعدّل الصف" : "الصف اتعدّل");
      })
    );
  }

  /* ---------------- router ---------------- */
  const routes = [
    [/^\/$/, () => landing()],
    [/^\/login\/?$/, () => loginView()],
    [/^\/signup\/?$/, () => signupView()],
    [/^\/dashboard\/?$/, () => dashboardView(), true],
    [/^\/lesson\/([\w-]+)\/?$/, (m) => lessonView(m[1]), true],
    [/^\/admin\/?$/, () => adminView(), true],
    [/^\/admin\/lessons\/?$/, () => adminLessons(), true],
    [/^\/admin\/lessons\/new\/?$/, () => adminLessonForm(null), true],
    [/^\/admin\/lessons\/([\w-]+)\/?$/, (m) => adminLessonForm(m[1]), true],
    [/^\/admin\/students\/?$/, () => adminStudents(), true],
  ];

  function notFound() {
    mountPharaoh(false);
    view.innerHTML = `<div class="page"><div class="wrap"><div class="empty">
      <h3>الصفحة مش موجودة</h3><p>يمكن الرابط غلط.</p>
      <p style="margin-top:1rem"><a class="btn btn--primary" href="/" data-link>الرئيسية</a></p>
    </div></div></div>`;
  }

  async function render() {
    renderTopbar();
    const path = location.pathname;
    const match = routes.find((r) => r[0].test(path));
    if (!match) return notFound();
    if (match[2] && !session) {
      return go("/login?next=" + encodeURIComponent(path + location.search), true);
    }
    try {
      await match[1](path.match(match[0]));
    } catch (err) {
      console.error(err);
      view.innerHTML = `<div class="page"><div class="wrap"><div class="alert">حصلت مشكلة غير متوقعة. حدّث الصفحة وجرّب تاني.</div></div></div>`;
    }
  }

  document.addEventListener("click", (e) => {
    const a = e.target.closest("a[data-link]");
    if (!a) return;
    const href = a.getAttribute("href");
    if (!href || href.startsWith("http") || a.target === "_blank") return;
    e.preventDefault();
    if (href.startsWith("/#")) {
      const id = href.slice(2);
      if (location.pathname !== "/") {
        history.pushState({}, "", "/");
        render();
      }
      setTimeout(() => {
        const target = document.getElementById(id);
        if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 120);
      return;
    }
    go(href);
  });

  window.addEventListener("popstate", render);

  /* ---------------- boot ---------------- */
  async function boot() {
    renderFooter();
    await loadGrades();
    await refreshAuth();
    sb.auth.onAuthStateChange((event, s) => {
      session = s || null;
      if (!session) profile = null;
    });
    await render();
  }

  boot();
})();
