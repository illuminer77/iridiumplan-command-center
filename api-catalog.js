/* Curated API directory for IRIDIUMPLAN. Catalog entries are recommendations, not claims of active credentials. */
(function () {
  "use strict";
  window.IRIDIUM_API_CATALOG = [
    {id:"openrouter",name:"OpenRouter",group:"ai",url:"https://openrouter.ai/",docs:"https://openrouter.ai/docs/api-reference/overview",use:"درگاه یکپارچه مدل‌های زبانی متعدد",priority:"خیلی بالا"},
    {id:"tavily",name:"Tavily",group:"research",url:"https://tavily.com/",docs:"https://docs.tavily.com/",use:"جست‌وجوی وب مخصوص عامل‌های هوش مصنوعی",priority:"خیلی بالا"},
    {id:"exa",name:"Exa",group:"research",url:"https://exa.ai/",docs:"https://docs.exa.ai/",use:"جست‌وجوی معنایی و تحقیق",priority:"بالا"},
    {id:"brave-search",name:"Brave Search API",group:"research",url:"https://brave.com/search/api/",docs:"https://api.search.brave.com/app/documentation/",use:"جست‌وجوی وب مستقل",priority:"بالا"},
    {id:"firecrawl",name:"Firecrawl",group:"research",url:"https://www.firecrawl.dev/",docs:"https://docs.firecrawl.dev/",use:"استخراج و تبدیل صفحات وب به داده",priority:"بالا"},
    {id:"fal",name:"fal.ai",group:"media",url:"https://fal.ai/",docs:"https://fal.ai/docs",use:"تولید تصویر، ویدئو و صوت با مدل‌های مختلف",priority:"خیلی بالا"},
    {id:"replicate",name:"Replicate",group:"media",url:"https://replicate.com/",docs:"https://replicate.com/docs",use:"اجرای مدل‌های متن‌باز و تخصصی",priority:"بالا"},
    {id:"runway",name:"Runway",group:"media",url:"https://runwayml.com/",docs:"https://docs.dev.runwayml.com/",use:"تولید و ویرایش ویدئو",priority:"بالا"},
    {id:"stability",name:"Stability AI",group:"media",url:"https://stability.ai/",docs:"https://platform.stability.ai/docs",use:"تولید و ویرایش تصویر",priority:"بالا"},
    {id:"bfl",name:"Black Forest Labs",group:"media",url:"https://bfl.ai/",docs:"https://docs.bfl.ai/",use:"مدل‌های FLUX برای تصویر",priority:"بالا"},
    {id:"luma",name:"Luma AI",group:"media",url:"https://lumalabs.ai/",docs:"https://docs.lumalabs.ai/",use:"تولید ویدئو و محتوای سه‌بعدی",priority:"متوسط"},
    {id:"elevenlabs",name:"ElevenLabs",group:"voice",url:"https://elevenlabs.io/",docs:"https://elevenlabs.io/docs",use:"صدای طبیعی، تبدیل متن و گفتار",priority:"خیلی بالا"},
    {id:"deepgram",name:"Deepgram",group:"voice",url:"https://deepgram.com/",docs:"https://developers.deepgram.com/",use:"تشخیص گفتار و پردازش صوت",priority:"بالا"},
    {id:"assemblyai",name:"AssemblyAI",group:"voice",url:"https://www.assemblyai.com/",docs:"https://www.assemblyai.com/docs",use:"رونویسی و تحلیل صوت",priority:"متوسط"},
    {id:"cartesia",name:"Cartesia",group:"voice",url:"https://cartesia.ai/",docs:"https://docs.cartesia.ai/",use:"تولید صدای کم‌تأخیر و مکالمه",priority:"بالا"},
    {id:"binance",name:"Binance API",group:"markets",url:"https://www.binance.com/",docs:"https://developers.binance.com/",use:"قیمت، معاملات، دفتر سفارش و WebSocket",priority:"خیلی بالا"},
    {id:"coingecko",name:"CoinGecko",group:"markets",url:"https://www.coingecko.com/en/api",docs:"https://docs.coingecko.com/",use:"قیمت و تاریخچه بازار رمزارز",priority:"خیلی بالا"},
    {id:"coinmarketcap",name:"CoinMarketCap",group:"markets",url:"https://coinmarketcap.com/api/",docs:"https://coinmarketcap.com/api/documentation/v1/",use:"رتبه، حجم و ارزش بازار رمزارز",priority:"بالا"},
    {id:"coinglass",name:"CoinGlass",group:"markets",url:"https://www.coinglass.com/",docs:"https://docs.coinglass.com/",use:"Funding، Open Interest و Liquidations",priority:"خیلی بالا"},
    {id:"massive",name:"Massive",group:"markets",url:"https://massive.com/",docs:"https://massive.com/docs",use:"داده سهام، آپشن و رمزارز",priority:"بالا"},
    {id:"finnhub",name:"Finnhub",group:"markets",url:"https://finnhub.io/",docs:"https://finnhub.io/docs/api",use:"سهام، فارکس و اخبار مالی",priority:"بالا"},
    {id:"twelvedata",name:"Twelve Data",group:"markets",url:"https://twelvedata.com/",docs:"https://twelvedata.com/docs",use:"قیمت و نمودار چند بازار",priority:"بالا"},
    {id:"alphavantage",name:"Alpha Vantage",group:"markets",url:"https://www.alphavantage.co/",docs:"https://www.alphavantage.co/documentation/",use:"داده مالی و شاخص‌ها",priority:"متوسط"},
    {id:"oanda",name:"OANDA",group:"markets",url:"https://www.oanda.com/",docs:"https://developer.oanda.com/",use:"داده و معاملات فارکس",priority:"متوسط"},
    {id:"fred",name:"FRED",group:"markets",url:"https://fred.stlouisfed.org/",docs:"https://fred.stlouisfed.org/docs/api/fred/",use:"شاخص‌های اقتصاد کلان",priority:"بالا"},
    {id:"tradingeconomics",name:"Trading Economics",group:"markets",url:"https://tradingeconomics.com/",docs:"https://docs.tradingeconomics.com/",use:"تقویم اقتصادی و داده‌های جهانی",priority:"بالا"},
    {id:"cloudflare",name:"Cloudflare API",group:"infra",url:"https://www.cloudflare.com/",docs:"https://developers.cloudflare.com/api/",use:"DNS، امنیت، Workers و زیرساخت",priority:"خیلی بالا"},
    {id:"n8n",name:"n8n",group:"infra",url:"https://n8n.io/",docs:"https://docs.n8n.io/api/",use:"اتوماسیون گردش کار",priority:"بالا"},
    {id:"telegram",name:"Telegram Bot API",group:"infra",url:"https://core.telegram.org/bots",docs:"https://core.telegram.org/bots/api",use:"اعلان و کنترل از تلگرام",priority:"بالا"},
    {id:"resend",name:"Resend",group:"infra",url:"https://resend.com/",docs:"https://resend.com/docs/api-reference/introduction",use:"ارسال ایمیل سیستمی",priority:"متوسط"},
    {id:"stripe",name:"Stripe",group:"infra",url:"https://stripe.com/",docs:"https://docs.stripe.com/api",use:"پرداخت و مدیریت اشتراک؛ وابسته به کشور و حساب",priority:"متوسط"}
  ];
})();