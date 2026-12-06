(function () {
  var KP = "Use the supplied photo as the identity reference: keep the person's face, facial features, skin tone and hairstyle recognizable. ";
  var KC = "Use the supplied photo of the car as the reference: keep the car's exact model, shape, color and wheels unchanged. ";
  var KG = "Use the supplied photo as the product reference: keep the product's exact shape, color, material and details unchanged. ";
  var KF = "Use the supplied photo as the reference for every person: keep each person's face, features and hairstyle recognizable. ";
  var PHOTO = " Photorealistic, high detail, no text, no watermark, no logos.";
  var ART = " High detail, clean composition, no text, no watermark, no logos.";
  var X = [];
  function add(c, keep, end, list) {
    list.forEach(function (x) { X.push({ c: c, e: x[0], n: x[1], p: keep + x[2] + end, photo: true }); });
  }

  add("Аватарки и соцсети", KP, ART, [
    ["🧸","3D-мультфильм","Stylized 3D animated movie character avatar, soft studio lighting, friendly expression, simple gradient background."],
    ["🎌","Аниме-аватар","Anime style avatar, clean line art, vibrant colors, soft cel shading, simple background."],
    ["🖼","Плоский минимализм","Flat vector illustration avatar, bold shapes, limited color palette, clean background."],
    ["🌈","Неоновый градиент","Portrait with a vivid neon gradient background in pink, blue and purple, glossy modern look."],
    ["😎","Стильный профиль","Stylish profile photo, blurred urban background, natural confident look, soft daylight."],
    ["🏋","Спорт","Athletic portrait in a modern gym, dramatic rim light, sportswear, energetic mood."],
    ["🎮","Геймер","Gamer portrait in a dark room lit by colorful RGB lights, headset, monitor glow."],
    ["🎧","Музыкант","Musician portrait on stage with colorful spotlights, haze, headphones, concert energy."],
    ["🧳","Тревел-блогер","Travel blogger portrait outdoors with a scenic blurred landscape behind, bright natural light."],
    ["💼","Профессионал","Clean professional profile portrait for a business network, neutral background, approachable smile."],
    ["🪐","Космос","Portrait with a deep space background, glowing nebula and stars, subtle cosmic light on the face."],
    ["🌸","Мягкая эстетика","Soft pastel aesthetic portrait, dreamy light, pink and cream tones, gentle film look."]
  ]);

  add("Арт и стили", KP, ART, [
    ["🎌","Аниме","Anime illustration style, expressive eyes, clean line art, cel shading."],
    ["🖌","Масляная живопись","Classical oil painting portrait, visible brush strokes, rich colors, museum quality."],
    ["💧","Акварель","Delicate watercolor painting, soft bleeding colors, white paper texture."],
    ["💥","Комикс","American comic book style, bold ink outlines, halftone dots, dynamic colors."],
    ["🧸","3D-анимация","3D animated movie style, soft lighting, expressive stylized features."],
    ["✏️","Карандаш","Detailed graphite pencil sketch, cross-hatching, paper texture, black and white."],
    ["🎨","Поп-арт","Pop art portrait, bold flat colors, thick outlines, halftone pattern background."],
    ["🪟","Витраж","Stained glass artwork, bright translucent colored pieces, black lead lines."],
    ["👾","Пиксель-арт","Pixel art portrait, 16-bit style, limited palette, crisp pixels."],
    ["📄","Бумажная аппликация","Layered paper cut art, soft shadows between layers, handcrafted look."],
    ["🔷","Low poly","Low poly geometric portrait, faceted triangles, gradient colors."],
    ["🌅","Импрессионизм","Impressionist painting, loose brushwork, dappled light, soft colors."]
  ]);

  add("Автомобили", KC, PHOTO, [
    ["🌃","Неоновый город","Parked on a wet city street at night, pink and blue neon reflections, cinematic mood."],
    ["🏔","Горная дорога","On a winding mountain road at golden hour, dramatic mountains and clouds behind."],
    ["🏁","Гоночная трасса","On a race track with motion blur background, dynamic angle, bright daylight."],
    ["❄️","Зимний лес","On a snowy forest road, light snowfall, soft winter light."],
    ["🏢","Студия-шоурум","In a clean premium showroom, glossy floor reflections, soft studio lights."],
    ["🏜","Пустыня","In a desert with orange dunes, warm sunset light, dust in the air."],
    ["🌊","Берег океана","On a coastal road by the ocean, sunset sky, sea spray."],
    ["🌧","Дождливый город","Under heavy rain in a city, wet asphalt, bokeh street lights."],
    ["📰","Ретро-реклама","Vintage 1960s print advertisement look, warm faded colors, painted style."],
    ["💨","Дрифт","Drifting on asphalt with tire smoke, motion blur, intense light."],
    ["🔧","Гараж","In a stylish garage with tools and warm lamps, industrial atmosphere."],
    ["🌇","Золотой час","Side view at golden hour, long shadows, warm glow on the body."]
  ]);

  add("Путешествия и локации", KP, PHOTO, [
    ["🗼","Париж","Standing on a Paris street with the Eiffel Tower in the background, soft morning light."],
    ["🌃","Токио ночью","In Tokyo at night, neon signs and bustling street behind, cinematic mood."],
    ["🏝","Санторини","On Santorini terraces with white buildings and blue domes, bright Mediterranean sun."],
    ["🗽","Нью-Йорк","In New York City, tall buildings and yellow taxis behind, golden hour light."],
    ["🏙","Дубай","In Dubai with a glittering skyline and a modern skyscraper behind, warm evening light."],
    ["🏔","Альпы","In the Swiss Alps, snowy peaks and green meadows behind, crisp clear air."],
    ["🌴","Бали","On a tropical beach in Bali, palm trees, turquoise water, soft sunset."],
    ["🛶","Венеция","In Venice beside a canal with gondolas and old colorful buildings."],
    ["🏛","Рим","In Rome near the Colosseum, warm stone, golden afternoon light."],
    ["🌌","Исландия","In Iceland under the northern lights, snowy landscape, winter clothing."],
    ["🦁","Сафари","On an African safari at sunset with savanna and acacia trees behind."],
    ["🎡","Лондон","In London with a red double-decker bus and a classic clock tower behind, soft overcast light."]
  ]);

  add("Товары для маркетплейсов", KG, PHOTO, [
    ["⚪","Белый фон","Clean pure white studio background, soft natural shadow beneath, e-commerce catalog style."],
    ["🌫","Серый градиент","Smooth light grey gradient studio background, soft shadow, premium product shot."],
    ["🪨","Мрамор","Placed on a white marble surface, soft window light, elegant minimal styling."],
    ["🪵","Дерево","On a warm wooden table, natural light, cozy lifestyle styling."],
    ["🎀","Пастель","Minimal pastel background in soft pink and beige, simple geometric props, studio light."],
    ["🖤","Тёмный люкс","On a black reflective surface with subtle golden accents, dramatic luxury lighting."],
    ["🌿","На природе","Outdoors on moss and stones with soft sunlight and green bokeh background."],
    ["🍳","Кухня","Styled in a bright modern kitchen scene, natural daylight, lifestyle product photo."],
    ["🛋","Гостиная","Styled in a cozy modern living room interior, soft light, lifestyle product photo."],
    ["💦","Брызги воды","Dynamic water splash around the product, fresh bright background, high-speed photography look."],
    ["🎄","Новогодний фон","Festive New Year setting with soft lights and fir branches, warm cozy mood."],
    ["📦","Фон под текст","Clean studio backdrop with empty space around the product for adding text later, even soft light."]
  ]);

  add("Мода и журнальные обложки", KP, PHOTO, [
    ["📰","Глянцевая обложка","Glossy fashion magazine cover composition, studio lighting, editorial pose, space at the top."],
    ["🏙","Уличная мода","Street style fashion photo, trendy outfit, urban background, natural light."],
    ["🥂","Вечерний образ","Elegant evening wear, formal outfit, luxurious interior, soft warm light."],
    ["🏃","Спорт-люкс","Athleisure fashion shoot, premium sportswear, bright modern backdrop."],
    ["⚪","Минимал","Minimalist fashion portrait, neutral tones, clean white studio, soft light."],
    ["🌼","Бохо","Bohemian style outfit, flowing fabrics, golden hour field, dreamy light."],
    ["📼","90-е","1990s fashion style, vintage outfit, film grain, slightly faded colors."],
    ["👖","Деним","All-denim outfit, casual city background, relaxed pose, daylight."],
    ["🧥","Осеннее пальто","Autumn fashion with a long coat, falling leaves, warm tones, park setting."],
    ["🏖","Летний пляж","Summer beach fashion, light clothing, bright sun, sea behind."],
    ["🎩","Старые деньги","Old money style, tailored classic clothing, mansion library, refined atmosphere."],
    ["💿","Y2K","Y2K fashion aesthetic, glossy colors, early 2000s outfit, playful studio backdrop."]
  ]);

  add("Праздники и открытки", KP, PHOTO, [
    ["🎄","Новый год","New Year celebration, decorated tree with glowing lights, cozy festive room, warm mood."],
    ["🎅","Дед Мороз","Wearing a classic red winter holiday costume with white fur trim, snowy village at night."],
    ["❄️","Снегурочка","Winter fairy-tale outfit in light blue and white, snowy forest, sparkling snow."],
    ["🕯","Рождество","Cozy Christmas by the fireplace, warm candles, knitted sweater, soft glow."],
    ["⛄","Зимняя сказка","Magical snowy landscape, soft falling snow, warm scarf, twilight blue light."],
    ["🎂","День рождения","Birthday party with balloons, confetti and a cake with candles, joyful bright mood."],
    ["💐","Весенний букет","Holding a bouquet of spring flowers, blooming garden, soft pastel light."],
    ["❤️","День влюблённых","Romantic scene with soft red and pink bokeh hearts, warm candle light."],
    ["🎃","Хэллоуин","Halloween night, carved pumpkins, candles, spooky but friendly mood, not scary."],
    ["💍","Свадебный образ","Elegant wedding attire, flowers and soft romantic light, garden venue."],
    ["🎓","Выпускной","Graduation day with a cap and gown, campus background, confetti, proud smile."],
    ["🥂","Новогодняя ночь","Festive party with sparkling drinks and golden lights, midnight celebration."]
  ]);

  add("Семейные", KF, PHOTO, [
    ["🏠","Студийный портрет","Classic family studio portrait, coordinated outfits, soft studio lighting, neutral backdrop."],
    ["🍂","Осенний парк","Family walking in an autumn park, golden leaves, warm afternoon light."],
    ["🎄","У ёлки","Family by a decorated New Year tree, cozy room, warm lights, festive mood."],
    ["🏖","Пляж на закате","Family on a beach at sunset, warm golden light, gentle waves."],
    ["📸","Ретро 70-х","Vintage 1970s family photo look, warm film tones, soft grain."],
    ["⛷","Зимняя прогулка","Family outdoors in winter clothes, snowy trees, soft sunlight."],
    ["🧺","Пикник","Family picnic on a green meadow, blanket and basket, sunny day."],
    ["🛋","Уютный дом","Family relaxing at home on a sofa, warm lamps, soft blankets, cozy mood."],
    ["🌻","Подсолнухи","Family in a field of sunflowers, bright summer sky, warm light."],
    ["⛰","В горах","Family hiking in mountains, scenic valley behind, fresh clear light."],
    ["🎬","Кино-семья","Cinematic family adventure scene with warm teal and orange grading, wide shot."],
    ["💌","Рождественская открытка","Christmas card style family portrait, evergreen branches, warm lights, festive."]
  ]);

  window.TPL_EXTRA = X;
})();