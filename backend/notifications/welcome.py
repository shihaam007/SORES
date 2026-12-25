"""
Welcome email for a new account made with "Continue with Google" (accounts/google.py).

Google has verified the address, so a welcome cannot be used to mail a stranger. Written in the person's
language (en / so / ar, Arabic right-to-left), with a plain-text part. Sent after commit in the background
(notifications/email.py): a failure is logged and never blocks the sign-up.
Email clients ignore <style> and external CSS, so the layout is tables with inline styles.
"""

from html import escape

from django.conf import settings

from .email import send_email_later

TEXT = {
    "en": {
        "subject": "Welcome to SORES, {name}!",
        "preheader": "Your SORES account is ready. Here is how to get started.",
        "title": "Welcome to SORES, {name}!",
        "intro": "We're glad you're here. Your account is ready on the Free plan, so you can start your research today.",
        "list_title": "What you can do on SORES",
        "features": [
            ("🔎", "Search research papers", "Find papers from around the world and read what matters."),
            ("📚", "Save and organise", "Keep the papers you need in one place, ready when you write."),
            ("📝", "Surveys and forms", "Build questionnaires, collect responses and analyse them."),
            ("🤖", "AI research assistant", "Ask questions and get help at every step of your study."),
        ],
        "cta": "Go to your dashboard",
        "google": "You signed up with Google. Next time, just choose “Continue with Google” to sign in.",
        "upgrade": "Need more? You can upgrade your plan at any time from your dashboard.",
        "signoff": "Happy researching,",
        "team": "The SORES team",
        "footer": "You are receiving this email because you created a SORES account.",
        "tagline": "Somali Researchers",
    },
    "so": {
        "subject": "Ku soo dhawoow SORES, {name}!",
        "preheader": "Akoonkaaga SORES waa diyaar. Halkan ka eeg sida aad u bilaabayso.",
        "title": "Ku soo dhawoow SORES, {name}!",
        "intro": "Aad ayaan ugu faraxsanahay inaad nagu soo biirtay. Akoonkaagu waa diyaar oo wuxuu ku jiraa qorshaha Free, sidaa darteed maanta ayaad bilaabi kartaa cilmi-baaristaada.",
        "list_title": "Waxa aad ku samayn karto SORES",
        "features": [
            ("🔎", "Raadi warqadaha cilmiga", "Hel warqado cilmi-baaris oo adduunka oo dhan ah, akhrina waxa muhiimka kuu ah."),
            ("📚", "Kaydi oo habee", "Warqadaha aad u baahan tahay hal meel ku hay, diyaarna u ahaada marka aad qorayso."),
            ("📝", "Sahan iyo foomam", "Samee su'aalo-weydiin, ururi jawaabaha, kadibna falanqee."),
            ("🤖", "Kaaliyaha cilmi-baarista ee AI", "Weydii su'aalo, hel caawimaad tallaabo kasta oo daraasaddaada ah."),
        ],
        "cta": "Tag dashboard-kaaga",
        "google": "Waxaad isku diiwaangelisay Google. Marka xigta, kaliya dooro “Ku sii wad Google” si aad u gasho.",
        "upgrade": "Ma u baahan tahay wax intaas ka badan? Wakhti kasta ayaad dashboard-kaaga ka kordhin kartaa qorshahaaga.",
        "signoff": "Cilmi-baaris wanaagsan,",
        "team": "Kooxda SORES",
        "footer": "Email-kan waxaa laguu soo diray sababtoo ah waxaad samaysatay akoon SORES ah.",
        "tagline": "Cilmi-baarayaasha Soomaaliyeed",
    },
    "ar": {
        "subject": "مرحبًا بك في SORES، {name}!",
        "preheader": "حسابك في SORES جاهز. إليك كيف تبدأ.",
        "title": "مرحبًا بك في SORES، {name}!",
        "intro": "يسعدنا انضمامك إلينا. حسابك جاهز على الخطة المجانية، فيمكنك أن تبدأ بحثك اليوم.",
        "list_title": "ما يمكنك فعله في SORES",
        "features": [
            ("🔎", "ابحث في الأوراق العلمية", "اعثر على أوراق بحثية من جميع أنحاء العالم واقرأ ما يهمك."),
            ("📚", "احفظ ونظّم", "احتفظ بالأوراق التي تحتاجها في مكان واحد، جاهزة عند الكتابة."),
            ("📝", "الاستبيانات والنماذج", "أنشئ استبيانات واجمع الردود وحلّلها."),
            ("🤖", "مساعد البحث بالذكاء الاصطناعي", "اطرح أسئلتك واحصل على المساعدة في كل خطوة من دراستك."),
        ],
        "cta": "انتقل إلى لوحة التحكم",
        "google": "لقد سجّلت باستخدام Google. في المرة القادمة، اختر «المتابعة باستخدام Google» لتسجيل الدخول.",
        "upgrade": "تحتاج إلى المزيد؟ يمكنك ترقية خطتك في أي وقت من لوحة التحكم.",
        "signoff": "بحثًا موفقًا،",
        "team": "فريق SORES",
        "footer": "تتلقى هذا البريد لأنك أنشأت حسابًا في SORES.",
        "tagline": "الباحثون الصوماليون",
    },
}

INK = "#070c2d"
BLUE = "#1a49e0"
SOFT = "#eef1fd"
LINE = "#d2dbfa"
MUTED = "#4b5073"


def first_name(user):
    return (user.full_name or "").split(" ")[0].strip() or user.email.split("@")[0]


def build(user):
    """(subject, text, html) of the welcome email for `user`, in their language."""
    lang = user.locale if user.locale in TEXT else "en"
    t = TEXT[lang]
    name = first_name(user)
    url = f"{settings.FRONTEND_URL}/dashboard"
    site = settings.FRONTEND_URL.split("://")[-1]
    rtl = lang == "ar"
    align = "right" if rtl else "left"
    subject = t["subject"].format(name=name)

    text = "\n".join(
        [
            t["title"].format(name=name),
            "",
            t["intro"],
            "",
            t["list_title"] + ":",
            *[f"- {title}: {desc}" for _, title, desc in t["features"]],
            "",
            f"{t['cta']}: {url}",
            "",
            t["google"],
            t["upgrade"],
            "",
            t["signoff"],
            t["team"],
            "",
            f"{t['footer']} · {site}",
        ]
    )

    e = lambda s: escape(s, quote=True)  # noqa: E731
    features = "".join(
        f"""<tr>
  <td width="52" valign="top" style="padding:0 0 18px 0">
    <div style="width:40px;height:40px;line-height:40px;border-radius:12px;background:{SOFT};text-align:center;font-size:20px">{icon}</div>
  </td>
  <td valign="top" style="padding:0 0 18px 0;text-align:{align}">
    <div style="font-size:15px;font-weight:bold;color:{INK};margin:2px 0 3px">{e(title)}</div>
    <div style="font-size:14px;line-height:21px;color:{MUTED}">{e(desc)}</div>
  </td>
</tr>"""
        for icon, title, desc in t["features"]
    )

    html = f"""<!DOCTYPE html>
<html lang="{lang}" dir="{'rtl' if rtl else 'ltr'}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{e(subject)}</title></head>
<body style="margin:0;padding:0;background:{SOFT};font-family:Segoe UI,Helvetica,Arial,sans-serif;color:{INK}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">{e(t['preheader'])}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:{SOFT};padding:32px 12px">
<tr><td align="center">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:18px;overflow:hidden;border:1px solid {LINE}">
    <tr><td style="background:{INK};background-image:linear-gradient(135deg,{INK} 0%,#0f1e6b 60%,{BLUE} 100%);padding:34px 36px 30px;text-align:center">
      <div style="font-size:34px;font-weight:800;letter-spacing:4px;color:#ffffff">SORES</div>
      <div style="font-size:13px;letter-spacing:1px;color:#c7d2fe;margin-top:6px">{e(t['tagline'])}</div>
    </td></tr>
    <tr><td dir="{'rtl' if rtl else 'ltr'}" style="padding:36px 36px 8px;text-align:{align}">
      <div style="font-size:42px;line-height:1">👋</div>
      <h1 style="font-size:24px;line-height:32px;margin:16px 0 12px;color:{INK}">{e(t['title'].format(name=name))}</h1>
      <p style="font-size:16px;line-height:25px;margin:0 0 26px;color:{MUTED}">{e(t['intro'])}</p>
      <div style="font-size:12px;font-weight:bold;letter-spacing:1.5px;text-transform:uppercase;color:{BLUE};margin:0 0 16px">{e(t['list_title'])}</div>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" dir="{'rtl' if rtl else 'ltr'}">{features}</table>
    </td></tr>
    <tr><td align="center" style="padding:6px 36px 30px">
      <a href="{e(url)}" style="display:inline-block;background:{BLUE};color:#ffffff;text-decoration:none;font-size:16px;font-weight:bold;padding:15px 34px;border-radius:12px">{e(t['cta'])} {'&larr;' if rtl else '&rarr;'}</a>
    </td></tr>
    <tr><td dir="{'rtl' if rtl else 'ltr'}" style="padding:0 36px 32px;text-align:{align}">
      <div style="background:{SOFT};border-radius:12px;padding:14px 16px;font-size:14px;line-height:21px;color:{MUTED}">
        <b style="color:{INK}">G</b>&nbsp; {e(t['google'])}<br><br>✨&nbsp; {e(t['upgrade'])}
      </div>
      <p style="font-size:15px;line-height:23px;margin:26px 0 0;color:{INK}">{e(t['signoff'])}<br><b>{e(t['team'])}</b></p>
    </td></tr>
    <tr><td style="border-top:1px solid {LINE};padding:20px 36px;text-align:center;font-size:12px;line-height:18px;color:#7a7f9a">
      {e(t['footer'])}<br><a href="{e(settings.FRONTEND_URL)}" style="color:{BLUE};text-decoration:none">{e(site)}</a>
    </td></tr>
  </table>
</td></tr>
</table>
</body>
</html>"""
    return subject, text, html


def send_welcome(user):
    """Queue the welcome email (after commit, in the background). False if email is not set up."""
    subject, text, html = build(user)
    return send_email_later(user.email, subject, text, html)
