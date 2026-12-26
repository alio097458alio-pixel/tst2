كورة بلس لايف - جالب بيانات المباريات

المحتويات:
- index.html: واجهة عرض المباريات.
- worker.js: وسيط آمن يطلب البيانات من RapidAPI دون كشف المفتاح للزوار.

1) نشر Cloudflare Worker:
- أنشئ Worker جديدًا في https://dash.cloudflare.com/
- الصق محتوى worker.js ثم Deploy.
- من Settings > Variables and Secrets أضف Secret باسم RAPIDAPI_KEY.
- ضع قيمة المفتاح من RapidAPI Authorization (لا تستخدم مفتاح corsproxy.io).
- أعد النشر إذا طلبت لوحة Cloudflare ذلك.

2) ضبط الموقع:
- افتح index.html.
- ابحث عن PUT_YOUR_CLOUDFLARE_WORKER_URL_HERE.
- استبدله برابط Worker، مثال https://kora-api.username.workers.dev
- ارفع index.html إلى استضافة موقعك أو GitHub Pages.

3) الاستخدام:
- كل المباريات: يجلب الصفحة الأولى.
- مباشر الآن / القادمة: يرسل status=live أو status=vs.
- التاريخ: DDMMYYYY.
- سحب كل الصفحات: يجمع الصفحات المتاحة حتى 50 صفحة كحد أمان للحصة.
- تحميل الصفحة التالية: يطلب الصفحة التالية عند توفرها.

مهم:
- لا تضع RAPIDAPI_KEY في index.html أو أي ملف JavaScript عام.
- الـ Worker يستخدم 20 مباراة لكل صفحة حسب توثيق API، ويحد جمع الكل إلى 50 صفحة لحماية الحصة.
- روابط البث لا تضمن أن تعمل داخل المتصفح؛ بعض الأنواع تحتاج ترويسات خاصة أو DRM وترخيصًا متوافقًا.
- إذا ظهر 401 فتأكد أن RAPIDAPI_KEY هو المفتاح السري من RapidAPI، وأن اشتراك API فعال على نفس الحساب.
