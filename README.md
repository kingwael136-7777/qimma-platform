# منصة القمة التعليمية

منصة دروس **دراسات اجتماعية** لـ **مستر محمد الحسيني أحمد** — ست صفوف من الرابع الابتدائي للثالث الإعدادي.
موقع ثابت (HTML/CSS/JS) بدون خطوة بناء، والبيانات والحسابات والملفات على Supabase.

---

## 1) الهوية والاسم

كل حاجة بتتغير من ملف واحد: **`config.js`**

```js
siteName: "منصة القمة التعليمية",
teacherName: "مستر محمد الحسيني أحمد",
subjectName: "دراسات اجتماعية",
```

غيّر القيم دي وبس، وكل الصفحات (اللوجو، الترويسة، الفوتر، النصوص) هتتحدث معاها.

## 2) الملفات

| ملف | وظيفته |
| --- | --- |
| `index.html` | الهيكل الأساسي للصفحة (Shell) |
| `styles.css` | كل التصميم (طابع أطلس/خريطة: رملي، طيني، زيتي النيل) |
| `app.js` | كل الشاشات: الرئيسية، التسجيل، الدروس، لوحة الإدارة، وتميمة المنصة (توت) |
| `config.js` | الهوية + مفاتيح Supabase — **الملف الوحيد اللي بيتعدل عند النقل** |
| `schema.sql` | مخطط قاعدة البيانات والسياسات — بيتشغّل مرة واحدة في SQL Editor |
| `vercel.json` | توجيه المسارات (SPA) |
| `mark.svg` | شعار المنصة |

## 3) قاعدة البيانات (Supabase)

المشروع الحالي: `qimma-platform` (المنظمة: منصة القمة التعليمية).

لتشغيل المخطط على مشروع جديد:

1. افتح **SQL Editor** في مشروع Supabase.
2. الصق محتوى `schema.sql` كله واضغط **Run**.
3. من **Authentication → Sign In / Providers** اتأكد إن:
   - *Allow new users to sign up* = مفعّل
   - *Confirm email* = **مقفول** (عشان الطالب يدخل على طول من غير كود إيميل)
4. من **Project Settings → API Keys** خد `Project URL` و `publishable key` وحطهم في `config.js`.

المخطط بيعمل:
- جدول `grades` (الصفوف الستة) و`lessons` و`lesson_files` و`profiles` و`app_secrets`.
- Row Level Security: الطالب يشوف بس دروس صفه المنشورة، والمدرس بس اللي يكتب.
- Bucket اسمه `lesson-files` في Storage للملفات والفيديوهات.

## 4) أول حساب مدرس

1. اعمل حساب عادي من `/signup` (أي إيميل).
2. ادخل على `/admin` — هتلاقي خانة **كود المدرس**.
3. اكتب الكود اللي في جدول `app_secrets` (المفتاح `admin_code`، والقيمة اللي اتولدت وقت تشغيل `schema.sql`).
4. الحساب بيتحول مدرس، ولوحة الإدارة بتفتح.

> لو الكود ضاع: `select value from public.app_secrets where key = 'admin_code';`
> ولو عايز تغيّره: `update public.app_secrets set value = 'كود-جديد' where key = 'admin_code';`

## 5) تشغيل محلي

الموقع ثابت، فمش محتاج build:

```bash
python3 -m http.server 3000
# أو
npx serve .
```

بس خلي بالك: المسارات (`/dashboard` …) محتاجة rewrites، فالأسهل تجربه على Vercel.

## 6) النقل لأكونت Vercel الجديد (kingwael7778)

1. اعمل مشروع Supabase جديد بنفس الطريقة (خطوة 3) — أو انقل المشروع الحالي من Supabase.
2. حدّث `supabaseUrl` و `supabaseKey` في `config.js`.
3. على Vercel: **Add New → Project** واستورد الريبو `qimma-platform`، من غير أي build settings (Framework Preset = Other).
4. مفيش متغيرات بيئة مطلوبة — كل الإعدادات في `config.js`، ومفيش دومين مكتوب في الكود.

## 7) اللي لسه (v1)

- المنصة بتبدأ فاضية عن قصد: المدرس هو اللي يضيف الدروس من `/admin/lessons/new`.
- الامتحانات القصيرة (Quizzes) لسه مش موجودة — دي الخطوة اللي بعد كده.
