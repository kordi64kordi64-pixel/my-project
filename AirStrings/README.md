# AirStrings | ساز سیمی مجازی با حرکت دست

پروژه FastAPI + MediaPipe Tasks برای شناسایی دو دست از طریق وب‌کم، کشیدن سیم مجازی با ژست نیشگون (Pinch)، نواختن سیم‌ها با حرکت انگشت اشاره و ضبط خروجی صوتی.

## ساختار

```text
app/
  main.py             FastAPI + WebSocket
  hand_tracker.py     MediaPipe Tasks detection of 21 landmarks per hand
  download_model.py   Downloads official hand_landmarker.task
  config.py           Paths, frame limits
static/
  index.html          Persian RTL interface
  style.css           Responsive styling
  geometry.js         Crossing / gesture math, unit-testable
  audio.js            Local Web Audio plucked-string synthesizer + recording
  app.js              Camera, gesture state, drawing, note selection
models/                ML model is downloaded once; not committed
start_windows.bat      Starts app without virtual environment
setup_windows.bat      Installs dependencies and official model
run.sh                 Linux/macOS entrypoint
requirements.txt
 tests/                API and JS geometry tests
```

## نصب در Windows (بدون venv)

1. نسخه 64-bit پایتون 3.12، 3.13 یا 3.14 را نصب کنید. طبق مستندات MediaPipe Tasks، نسخه‌های 3.9 تا 3.14 پشتیبانی می‌شوند.
2. ZIP را Extract کنید؛ از داخل پوشه برنامه `setup_windows.bat` را اجرا کنید تا وابستگی‌ها و مدل رسمی گوگل دریافت شوند (فقط اولین بار اینترنت لازم است).
3. فایل `start_windows.bat` را اجرا کنید و آدرس زیر را در Chrome یا Edge باز کنید:

   `http://127.0.0.1:8000`

4. روی **فعال‌سازی دوربین و صدا** بزنید و اجازه وب‌کم را تأیید کنید.

### روش دستوری

```powershell
py -m pip install -r requirements.txt
py -m app.download_model
py -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

اگر دستور `py` در سیستم وجود نداشت، از `python` استفاده کنید. دستور `python --version` را بررسی کنید.

## راهنمای نوازندگی

- حالت «رسم سیم» را انتخاب کنید؛ نوک شست و اشاره را به هم برسانید، در هوا حرکت دهید و باز کنید؛ سیم روی تصویر ثبت می‌شود.
- برای تست بدون دوربین، در همین حالت با ماوس روی تصویر Drag کنید.
- حالت «نوازندگی» را بزنید؛ با نوک انگشت اشاره **از روی سیم عبور کنید** تا نت پخش شود؛ حرکت آرام و بدون عبور کامل لزوماً صدا نمی‌دهد.
- حالت «سیم‌های آماده» پنج سیم از پیش تنظیم شده می‌سازد.
- از منوی گام، گام موسیقی را انتخاب کنید، میزان صدا و ساز (گیتار/هارپ/سینت) را تغییر دهید.
- ضبط خروجی صدا از دکمه ضبط و توقف امکان‌پذیر است؛ فرمت فایل وابسته به مرورگر WebM/Opus است.
- برای موسیقی دقیق بهتر است نور کافی، پس‌زمینه ساده و فاصله تقریباً 0.5 تا 1.5 متر از دوربین داشته باشید.

## معماری و حریم خصوصی

مرورگر فریم‌های فشرده JPEG را در شبکه لوکال وب‌سوکت به FastAPI ارسال می‌کند. پردازش با MediaPipe در پایتون انجام می‌شود و مختصات 21 مفصل هر دست برمی‌گردد. رسم و ساخت صدا با Canvas/WebAudio در مرورگر انجام می‌شود تا صدا سریع‌تر پخش شود. تصویرها/صداها روی سرور ذخیره نمی‌شوند. این نسخه برای استفاده روی همان لپ‌تاپ و `127.0.0.1` طراحی شده است. برای میزبانی عمومی باید HTTPS، احراز هویت، محدودسازی دسترسی و مدیریت چندکاربره اضافه شود.

## رفع ایرادهای متداول

- `No module named mediapipe`: در همان پایتونی که برنامه را اجرا می‌کنید `py -m pip install -r requirements.txt` را اجرا کنید.
- مدل یافت نشد یا خطای اینترنت: `py -m app.download_model` را اجرا کنید؛ در صورت فیلتر شدن دانلود، فایل رسمی `hand_landmarker.task` را از آدرس داخل `app/config.py` دانلود و در `models/` بگذارید.
- وب‌کم باز نمی‌شود: دسترسی Camera ویندوز را فعال کنید؛ برنامه‌های Zoom/Teams را ببندید؛ حتماً از `localhost` یا `127.0.0.1` استفاده کنید.
- صدا شنیده نمی‌شود: ابتدا روی دکمه فعال‌سازی بزنید؛ صدای سیستم/تب را بررسی کنید.
- پاسخ کُند: نور را بهتر کنید؛ در Chrome/Edge از دوربین 640×480 استفاده می‌شود؛ چند تب سنگین را ببندید.
- پورت اشغال است: پردازش قبلی سرور را متوقف کنید. برای تغییر پورت باید لیست Origin در `app/main.py` هم به‌روزرسانی شود.

## تست

```powershell
py -m pip install pytest httpx
py -m pytest -q
node tests/geometry.test.cjs
```

## منابع

- MediaPipe Hand Landmarker: https://developers.google.com/edge/mediapipe/solutions/vision/hand_landmarker
- MediaPipe Python Setup: https://developers.google.com/edge/mediapipe/solutions/setup_python
- FastAPI WebSocket: https://fastapi.tiangolo.com/advanced/websockets/

## محدودیت‌های این نسخه

- این پروژه ساز مجازی **دوبعدی روی تصویر دوربین** است، نه هولوگرام یا تشخیص عمق سه‌بعدی.
- خروجی صوتی فقط از نت‌ها/سیم‌های مجازی تولید می‌شود و صدای محیط ضبط نمی‌شود.
- مدل برای **حداکثر دو دست** تنظیم شده؛ سرعت به CPU لپ‌تاپ بستگی دارد.

## رفع مشکل دوربین — نسخه 1.1

- دوربین اکنون مستقل از صدای مرورگر و بارگذاری MediaPipe روشن می‌شود؛ نبود مدل یا قطع WebSocket دیگر تصویر را خاموش نمی‌کند.
- در پنل «انتخاب وب‌کم» می‌توانید میان وب‌کم‌های متصل جابه‌جا شوید. برای بررسی مستقل بدون هوش مصنوعی به `http://127.0.0.1:8000/camera-test` بروید.
- در Chrome/Edge نشانی **دقیق** `http://127.0.0.1:8000` را باز کنید؛ از `file://` و آدرس شبکه بدون HTTPS استفاده نکنید. مرورگر تنها در secure context به دوربین دسترسی می‌دهد.
- در تنظیمات ویندوز: Settings → Privacy & security → Camera؛ گزینه‌های Camera access و Let desktop apps access your camera روشن باشند. مجوز Camera در مرورگر را هم Allow کنید.
- اگر خطای `NotReadableError` دیدید، Teams/Zoom/Camera و هر برنامه دیگر متصل به دوربین را ببندید و دوباره امتحان کنید.
- اگر تصویر روشن شد ولی نقاط انگشت‌ها نمایش داده نشدند، `setup_windows.bat` را اجرا کنید تا مدل و MediaPipe نصب شوند. فایل `.task` در پوشه models پس از دریافت ایجاد می‌شود.
- با استفاده از دکمه «اتصال مجدد تشخیص دست» می‌توان اتصال موتور را بدون خاموش کردن دوربین برقرار کرد.
