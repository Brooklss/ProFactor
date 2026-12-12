// Food search: built-in common foods (instant, offline) + your custom foods/recipes + online databases.
import { S, list, apiFetch, getAuth } from './store.js';
import { NKEYS } from './calc.js';

// name, kcal, protein, carbs, fat, fiber, sugar, sodium(mg) per 100 g; servings "label=g;label=g"
const BASE = `
Egg, whole, large|143|12.6|0.7|9.5|0|0.4|142|1 large=50;2 large=100;3 large=150
Egg white|52|10.9|0.7|0.2|0|0.7|166|1 large white=33;1 cup=243
Chicken breast, cooked, skinless|165|31|0|3.6|0|0|74|1 breast=172;4 oz=113;1 cup diced=140
Chicken breast, raw|120|22.5|0|2.6|0|0|45|4 oz=113;1 lb=454
Chicken thigh, cooked, skinless|209|26|0|10.9|0|0|88|1 thigh=52;4 oz=113
Ground beef 90/10, cooked|217|26.1|0|11.7|0|0|72|4 oz=113;3 oz=85
Ground beef 80/20, cooked|254|25.8|0|16.1|0|0|82|4 oz=113;3 oz=85
Ground turkey 93/7, cooked|176|23|0|9.2|0|0|78|4 oz=113
Steak, sirloin, cooked|206|29.5|0|8.9|0|0|58|6 oz=170;8 oz=227
Salmon, cooked|206|22.1|0|12.4|0|0|61|1 fillet=154;4 oz=113
Tuna, canned in water|116|25.5|0|0.8|0|0|247|1 can drained=142;3 oz=85
Shrimp, cooked|99|24|0.2|0.3|0|0|111|4 oz=113;10 large=55
Tilapia, cooked|128|26.2|0|2.7|0|0|56|1 fillet=87
Pork chop, cooked|231|25.7|0|13.5|0|0|62|1 chop=145
Bacon, cooked|541|37|1.4|42|0|0|1717|1 slice=8;3 slices=24
Deli turkey|104|17.1|4.2|1.7|0|3.6|1015|1 slice=28;2 oz=56
Tofu, firm|144|17.3|2.8|8.7|2.3|0.6|14|1/2 cup=126;3 oz=85
Tempeh|192|20.3|7.6|10.8|0|0|9|3 oz=85
Greek yogurt, plain, nonfat|59|10.2|3.6|0.4|0|3.2|36|1 container=170;1 cup=245
Greek yogurt, plain, whole|97|9|4|5|0|4|35|1 container=170;1 cup=245
Cottage cheese, 2%|81|10.5|4.8|2.3|0|4.1|308|1/2 cup=113;1 cup=226
Milk, 2%|50|3.3|4.8|2|0|5.1|47|1 cup=244
Milk, whole|61|3.2|4.8|3.3|0|5.1|43|1 cup=244
Milk, skim|34|3.4|5|0.1|0|5.1|42|1 cup=245
Almond milk, unsweetened|15|0.6|0.3|1.2|0.2|0|72|1 cup=240
Cheddar cheese|403|22.9|3.1|33.3|0|0.5|653|1 slice=28;1 oz=28;1 cup shredded=113
Mozzarella, part-skim|254|24.3|2.8|15.9|0|1|619|1 oz=28
Parmesan, grated|431|38.5|4.1|28.6|0|0.9|1529|1 tbsp=5
Butter|717|0.9|0.1|81|0|0.1|11|1 tbsp=14;1 tsp=5
Whey protein powder|400|80|8|6|0|4|200|1 scoop=30
Casein protein powder|360|80|9|2|0|2|300|1 scoop=33
White rice, cooked|130|2.7|28.2|0.3|0.4|0.1|1|1 cup=158;1/2 cup=79
Brown rice, cooked|123|2.7|25.6|1|1.6|0.2|4|1 cup=195
Quinoa, cooked|120|4.4|21.3|1.9|2.8|0.9|7|1 cup=185
Oats, rolled, dry|379|13.2|67.7|6.5|10.1|1|6|1/2 cup=40;1 cup=81
Oatmeal, cooked with water|71|2.5|12|1.5|1.7|0.3|4|1 cup=234
Pasta, cooked|158|5.8|30.9|0.9|1.8|0.6|1|1 cup=140;2 oz dry=56
Pasta, dry|371|13|74.7|1.5|3.2|2.7|6|2 oz=56
Bread, whole wheat|252|12.4|42.7|3.5|6|4.4|450|1 slice=32
Bread, white|266|8.9|49.4|3.3|2.4|5.7|490|1 slice=27
Bagel, plain|257|10|50.5|1.6|2.2|5.1|430|1 bagel=105
Tortilla, flour|306|8|51|7.7|3.4|2.6|620|1 medium (8in)=49;1 large=72
Tortilla, corn|218|5.7|44.6|2.9|6.3|0.9|45|1 tortilla=26
Potato, baked, with skin|93|2.5|21.2|0.1|2.2|1.2|10|1 medium=173;1 large=299
Sweet potato, baked|90|2|20.7|0.2|3.3|6.5|36|1 medium=114;1 cup=200
French fries|312|3.4|41|15|3.8|0.3|210|medium serving=117;small=71
Banana|89|1.1|22.8|0.3|2.6|12.2|1|1 medium=118;1 large=136;1 small=101
Apple|52|0.3|13.8|0.2|2.4|10.4|1|1 medium=182;1 large=223
Orange|47|0.9|11.8|0.1|2.4|9.4|0|1 medium=131
Strawberries|32|0.7|7.7|0.3|2|4.9|1|1 cup=152
Blueberries|57|0.7|14.5|0.3|2.4|10|1|1 cup=148
Grapes|69|0.7|18.1|0.2|0.9|15.5|2|1 cup=151
Pineapple|50|0.5|13.1|0.1|1.4|9.9|1|1 cup=165
Mango|60|0.8|15|0.4|1.6|13.7|1|1 cup=165;1 mango=336
Watermelon|30|0.6|7.6|0.2|0.4|6.2|1|1 cup=152;1 wedge=286
Avocado|160|2|8.5|14.7|6.7|0.7|7|1 avocado=150;1/2 avocado=75
Raisins|299|3.1|79.2|0.5|3.7|59.2|11|1 box=43;1/4 cup=40
Dates, medjool|277|1.8|75|0.2|6.7|66.5|1|1 date=24
Broccoli, cooked|35|2.4|7.2|0.4|3.3|1.4|41|1 cup=156
Broccoli, raw|34|2.8|6.6|0.4|2.6|1.7|33|1 cup=91
Spinach, raw|23|2.9|3.6|0.4|2.2|0.4|79|1 cup=30
Mixed salad greens|17|1.5|3|0.2|1.6|0.7|28|2 cups=85
Carrots, raw|41|0.9|9.6|0.2|2.8|4.7|69|1 medium=61;1 cup chopped=128
Bell pepper, red|31|1|6|0.3|2.1|4.2|4|1 medium=119
Tomato|18|0.9|3.9|0.2|1.2|2.6|5|1 medium=123;1 cup cherry=149
Cucumber|15|0.7|3.6|0.1|0.5|1.7|2|1 cup sliced=104
Onion|40|1.1|9.3|0.1|1.7|4.2|4|1 medium=110
Green beans, cooked|35|1.9|7.9|0.3|3.2|1.6|1|1 cup=125
Corn, sweet, cooked|96|3.4|21|1.5|2.4|4.5|1|1 ear=103;1 cup=164
Peas, green, cooked|84|5.4|15.6|0.2|5.5|5.9|3|1 cup=160
Mushrooms|22|3.1|3.3|0.3|1|2|5|1 cup=70
Zucchini|17|1.2|3.1|0.3|1|2.5|8|1 medium=196
Cauliflower|25|1.9|5|0.3|2|1.9|30|1 cup=107
Black beans, cooked|132|8.9|23.7|0.5|8.7|0.3|1|1 cup=172;1/2 cup=86
Chickpeas, cooked|164|8.9|27.4|2.6|7.6|4.8|7|1 cup=164
Lentils, cooked|116|9|20.1|0.4|7.9|1.8|2|1 cup=198
Hummus|166|7.9|14.3|9.6|6|0.3|379|2 tbsp=30
Peanut butter|588|25.1|20|50.4|6|9.2|459|1 tbsp=16;2 tbsp=32
Almond butter|614|21|18.8|55.5|10.3|4.4|7|1 tbsp=16
Almonds|579|21.2|21.6|49.9|12.5|4.4|1|1 oz (23 nuts)=28;1/4 cup=36
Peanuts|567|25.8|16.1|49.2|8.5|4|18|1 oz=28
Walnuts|654|15.2|13.7|65.2|6.7|2.6|2|1 oz=28
Cashews|553|18.2|30.2|43.8|3.3|5.9|12|1 oz=28
Chia seeds|486|16.5|42.1|30.7|34.4|0|16|1 tbsp=12
Olive oil|884|0|0|100|0|0|2|1 tbsp=13.5;1 tsp=4.5
Coconut oil|892|0|0|99|0|0|0|1 tbsp=13.6
Honey|304|0.3|82.4|0|0.2|82.1|4|1 tbsp=21;1 tsp=7
Maple syrup|260|0|67|0.1|0|60.5|12|1 tbsp=20
Sugar, white|387|0|100|0|0|100|1|1 tsp=4;1 tbsp=12.5
Dark chocolate 70-85%|598|7.8|45.9|42.6|10.9|24|20|1 square=10;1 oz=28
Granola|471|10|64|20|5|24|24|1/2 cup=61
Cereal, corn flakes|357|7.5|84|0.4|3.3|9.5|729|1 cup=28
Popcorn, air-popped|387|12.9|77.8|4.5|14.5|0.9|8|1 cup=8;3 cups=24
Pizza, cheese|266|11.4|33.3|9.7|2.3|3.6|598|1 slice=107
Hamburger, fast food|254|13|28|10|1.3|6|440|1 burger=110
Burrito, beef and bean|206|9|25|8|3|1.5|540|1 burrito=230
Sushi roll, california|129|2.9|18.4|4.6|1|3.5|428|1 roll (8 pc)=200
Ketchup|101|1|27.4|0.1|0.3|21.3|907|1 tbsp=17
Mayonnaise|680|1|0.6|75|0|0.6|635|1 tbsp=13.8
Ranch dressing|430|1.3|5.9|44.5|0|4.7|901|2 tbsp=30
Salsa|36|1.5|7|0.2|1.9|4|430|2 tbsp=36
Soy sauce|53|8.1|4.9|0.6|0.8|0.4|5493|1 tbsp=16
Orange juice|45|0.7|10.4|0.2|0.2|8.4|1|1 cup=248
Coffee, black|1|0.1|0|0|0|0|2|1 cup=240
Latte, whole milk|54|2.9|4.3|2.8|0|4.1|42|12 oz=355;16 oz=473
Cola|42|0|10.6|0|0|9|4|1 can=368
Beer, regular|43|0.5|3.6|0|0|0|4|1 can (12 oz)=356
Wine, red|85|0.1|2.6|0|0|0.6|4|1 glass (5 oz)=148
Protein bar|360|33|40|11|10|6|250|1 bar=60
Rice cakes|387|8.2|81.5|2.8|4.2|0.9|29|1 cake=9
Beef jerky|410|33.2|11|25.6|1.8|9|1785|1 oz=28
`;

function parseBase() {
  return BASE.trim().split('\n').map((line, i) => {
    const [name, cal, p, c, f, fiber, sugar, sodium, sv] = line.split('|');
    const servings = (sv || '').split(';').filter(Boolean).map(s => { const [label, g] = s.split('='); return { label: `${label} (${g} g)`, g: Number(g) }; });
    return { key: `gen:${i}:${name}`, name, per100: { cal: +cal, p: +p, c: +c, f: +f, fiber: +fiber, sugar: +sugar, sodium: +sodium }, servings, source: 'Common' };
  });
}

// Ethiopian & Eritrean dishes. Per 100 g, estimated from typical home/restaurant recipes
// (stews include the oil or niter kibbeh they're cooked in). Last field = other names for search.
const ETH = `
Injera (teff)|125|4.2|25|0.9|3|0.5|15|1 large injera (restaurant, ~50 cm)=200;1 medium home injera=125;1/2 large injera=100;1/4 injera=50;1 rolled piece=40|enjera tayta taita teff bread
Injera (teff & wheat/barley mix)|140|4.5|28|0.9|2.4|0.6|20|1 large injera (restaurant, ~50 cm)=200;1 medium home injera=125;1/2 large injera=100;1/4 injera=50;1 rolled piece=40|enjera mixed
Shiro wat|140|6|14|7|4|1.5|360|1 cup=240;1 scoop on injera=100|shiro wot tsebhi shiro chickpea stew
Shiro tegabino (thick)|165|7|15|9|4.5|1.5|400|1 clay pot serving=250;1 cup=240|tegabino shiro
Bozena shiro (with beef)|170|10|11|9.5|3.5|1.5|380|1 cup=240|bozena shiro beef
Misir wat (spicy red lentils)|130|6.5|15|5|5|1.8|300|1 cup=240;1 scoop on injera=100|misir wot red lentil stew tsebhi birsen
Misir alicha (mild lentils)|120|6.5|15|4|5|1.5|260|1 cup=240;1 scoop on injera=100|misir alicha lentil
Kik alicha (yellow split peas)|120|6.5|16|3.5|5.5|1.5|280|1 cup=240;1 scoop on injera=100|kik alicha split pea ater
Kik wat (spicy split peas)|130|6.5|16|4.5|5.5|1.8|300|1 cup=240;1 scoop on injera=100|kik wot split pea
Doro wat (chicken & egg stew)|160|11|6|10.5|1.5|2.5|380|1 leg + egg + sauce=300;1 cup=240;1 scoop on injera=120|doro wot chicken stew tsebhi dorho dorho
Key wat (spicy beef stew)|190|15|5|12|1.5|2|400|1 cup=240;1 scoop on injera=120|key wot sega wat zigni beef stew
Alicha wat (mild beef/lamb stew)|170|15|4|10|1|1.5|330|1 cup=240;1 scoop on injera=120|alicha wot sega alicha
Yebeg wat (lamb stew)|200|14|5|14|1.5|2|380|1 cup=240|yebeg wot lamb stew
Beef tibs|215|22|3|13|0.7|1.2|320|1 plate=250;1 cup=150|tibs siga tibs derek tibs zil zil key tibs beef
Lamb tibs|240|20|3|16.5|0.7|1.2|320|1 plate=250;1 cup=150|tibs yebeg tibs lamb
Chicken tibs|175|21|3|9|0.7|1.2|320|1 plate=250|doro tibs chicken
Fish tibs (asa tibs)|200|20|6|11|0.8|1|300|1 plate=250|asa tibs fish
Asa wat (fish stew)|150|14|5|8|1.2|1.8|340|1 cup=240|asa wot fish stew
Kitfo|280|19|0.5|22.5|0.2|0|120|1 order=200;1/2 order=100|kitfo ketfo raw minced beef leb leb
Gored gored|230|21|1|16|0.3|0|150|1 order=200|gored gored raw beef
Dulet|200|17|3|13|0.8|1|260|1 order=180|dulet tripe liver
Gomen (collard greens)|70|2.5|6|4.5|3|1|200|1 cup=190;1 scoop on injera=100|gomen hamli collards
Gomen be siga (greens with beef)|130|9|5|8.5|2.5|1|260|1 cup=200|gomen besiga
Atkilt wat (cabbage, potato, carrot)|85|1.5|10|4.5|2.5|3|220|1 cup=200;1 scoop on injera=100|atkilt wot tikil gomen cabbage
Fasolia (green beans & carrots)|70|2|8|3.5|3|3|180|1 cup=180;1 scoop on injera=100|fasolia green beans
Duba wat (pumpkin stew)|65|1.2|9|3|1.8|3.5|180|1 cup=240|duba pumpkin
Ingudai tibs (mushroom)|90|3|6|6|2|2|250|1 plate=200|ingudai mushroom tibs
Azifa (green lentil salad)|120|6.5|15|4|6|1.5|180|1/2 cup=100;1 cup=200|azifa lentil salad
Timatim salad|50|1|5|3|1.3|3|150|1 cup=150|timatim fitfit tomato salad selata
Timatim fitfit (with injera)|110|2.8|17|3.5|2.4|2.5|200|1 plate=250|timatim fitfit
Beyaynetu (fasting combo, no injera)|110|4.5|12|5|4.5|2|260|1 platter toppings=450|beyaynetu yetsom combo vegan platter
Firfir (injera in berbere sauce)|160|3.8|22|6.5|2.5|1|300|1 plate=300;1 cup=200|firfir fitfit fit fit
Quanta firfir (dried beef)|200|10|20|9|2.2|1|420|1 plate=300|quanta firfir kwanta
Tibs firfir|190|9|20|8.5|2|1|350|1 plate=300|tibs firfir
Chechebsa (kita firfir)|330|6|38|17|2|2|300|1 plate=250|chechebsa kita firfir
Kategna|260|5|30|13|2.5|0.8|280|1 piece=80|kategna injera berbere butter
Suf fitfit (sunflower)|180|5|20|9|2.5|0.6|150|1 plate=250|suf fitfit sunflower
Enkulal firfir (eggs, tomato, onion)|150|9.5|4|11|0.8|2.5|300|1 plate=200|enkulal firfir scrambled eggs
Ful (stewed fava beans)|130|7|15|5|5|1|320|1 bowl=300;1 cup=240|ful medames foul fava
Genfo (barley porridge)|170|3.5|24|7|3|0.5|120|1 bowl=300|genfo ganfo barley porridge
Kinche (cracked wheat)|150|4|22|5|3|0.3|130|1 bowl=250|kinche qinche cracked wheat
Ayib (fresh cheese)|100|14|3.5|3|0|3|50|1/2 cup=110;1 tbsp=15|ayib aybe cottage cheese
Niter kibbeh (spiced butter)|880|0.3|0.5|98|0|0.1|5|1 tbsp=13;1 tsp=4.5|niter kibe kibbeh tesmi spiced butter
Berbere (spice blend)|300|12|55|8|30|10|1200|1 tbsp=7;1 tsp=2.5|berbere spice
Mitmita (chili blend)|290|12|50|9|28|8|1500|1 tsp=2.5|mitmita
Awaze (chili paste)|150|4|15|8|6|4|900|1 tbsp=16|awaze
Ambasha (bread)|280|8|52|4.5|2|5|380|1 slice=60;1 wedge=90|ambasha himbasha bread
Dabo (Ethiopian bread)|270|8.5|52|3.5|2.5|4|400|1 slice=50|dabo defo dabo bread
Kocho (enset bread)|205|1|48|0.4|4|0.5|10|1 piece=100|kocho enset
Sambusa, lentil|270|7|30|13.5|4|1.5|380|1 piece=50|sambusa sambosa samosa lentil
Sambusa, beef|290|10|25|16|2|1|420|1 piece=55|sambusa sambosa samosa beef
Dabo kolo|450|9|60|19|2.5|6|350|1 handful=30;1 cup=100|dabo kolo snack
Kolo (roasted barley)|390|12|70|6|12|1|10|1 handful=30;1 cup=100|kolo roasted barley chickpea
Teff flour|367|13.3|73|2.4|8|1.8|12|1 cup=193;1/4 cup=48|teff tef flour
Ethiopian coffee (buna, black)|2|0.1|0|0|0|0|2|1 cini cup=60;3 cups=180|buna bunna coffee
Ethiopian coffee with sugar|30|0.1|7.5|0|0|7.5|2|1 cini cup=60|buna sugar coffee
Shai (spiced tea, sweetened)|30|0|7.5|0|0|7.5|2|1 glass=200|shai tea
Ethiopian macchiato|45|2.5|4|2|0|4|35|1 glass=150|macchiato makiato
Spris (layered juice)|60|0.5|14|0.2|1.2|12|5|1 glass=350|spris juice avocado mango
Atmit (oat/barley drink)|90|2.5|15|2.5|1.5|5|40|1 cup=240|atmit
Tej (honey wine)|75|0|8|0|0|7|5|1 berele glass=250|tej honey wine mead
Tella (home-brewed beer)|45|0.5|5|0|0|1|5|1 glass=300|tella tela beer
Injera (white teff, thin)|120|4|24.5|0.8|2.8|0.5|15|1 large injera (restaurant, ~50 cm)=180;1 medium home injera=115;1/2 large injera=90|nech teff injera white
Doro alicha (mild chicken stew)|140|12|4|8.5|1|2|330||doro alicha mild chicken
Minchet abish (minced beef stew)|200|14|5|14|1.5|2|420||minchet abish minced beef kima
Minchet abish alicha (mild)|185|14|4|12.5|1|1.5|360||minchet alicha minced beef mild
Yebeg alicha (mild lamb stew)|180|14|3|12.5|1|1.5|340||yebeg alicha lamb mild
Dinich wat (potato stew)|110|2|15|5|2|1.5|300||dinich wot potato
Bamia wat (okra stew)|90|2.5|9|5|3.5|3|280||bamia okra
Shimbra asa (chickpea dumpling stew)|170|8|18|7.5|5|2|350||shimbra asa chickpea dumpling
Atar kik alicha with potatoes|115|5|17|3.5|4.5|1.5|270||ater kik potato
Ayibe be gomen (cheese & greens)|110|7|4|7.5|2|1|250||ayib gomen kitfo side
Shiro fitfit (shiro with injera pieces)|150|5|22|5|4|1|330||shiro fitfit firfir
Hilbet (Eritrean legume paste)|120|6|14|4.5|4|1|280||hilbet eritrean
Tsebhi birsen (Eritrean lentil stew)|135|6.5|15|5.5|5|1.8|310||tsebhi birsen eritrean lentil
Zigni (Eritrean spicy beef stew)|195|15|5|12.5|1.5|2|410||zigni tsebhi sga eritrean beef
Awaze tibs|210|17|4|14|1|1.5|420||awaze tibs spicy
Shekla tibs (sizzling clay pan)|230|18|3|16|0.5|1|400||shekla tibs
Derek tibs (dry fried beef)|250|22|2|17|0.5|0.5|380||derek tibs dry
Zilzil tibs (beef strips)|220|18|3|15|0.5|1|390||zilzil tibs strips
Kurt (raw beef cubes)|130|21|0|5|0|0|60||kurt tere siga raw beef
Kitfo leb leb (lightly cooked)|260|19|1|20|0|0|300||kitfo lebleb
Ga'at (Eritrean porridge with butter)|180|4|26|7|2.5|1|200|1 bowl=300|gaat ga at genfo eritrean
Tihlo (Tigray barley balls with sauce)|200|6|35|4|5|1|300|1 plate=300;5 balls=100|tihlo tigray
Fata (bread with sauce & yogurt)|190|6|25|7|2|3|380|1 plate=350|fata
Dirkosh firfir (dry injera with sauce)|170|5|27|5|3|1|330||dirkosh firfir
Yetsom beyaynetu with injera (full plate)|125|4.5|19|3.5|4|1|240|1 full fasting platter=800;1/2 platter=400|beyaynetu bayenetu fasting combo with injera
Mahberawi (meat combo with injera)|165|10|17|6.5|2.5|1|330|1 full platter=800;1/2 platter=400|mahberawi meat combo
Telba (flaxseed drink)|90|3|8|5|4|3|15|1 glass=250|telba flax
Besso (roasted barley drink)|80|2.5|15|1|2.5|4|10|1 glass=250|besso beso
Kolo with peanuts|440|13|60|17|9|4|200|1 handful=30;1 cup=100|kolo peanut
Ethiopian pasta (with sugo)|150|5|25|3.5|1.5|3|220|1 plate=350|pasta be sugo spaghetti
`;
// Standard portion choices, added to every dish of that kind (on top of any dish-specific ones).
const ETH_PORTIONS = {
  stew: 'Small scoop on injera=60;Scoop on injera=100;1/2 cup=120;1 cup=240;Restaurant serving=300;Big bowl=400',
  meat: 'Small portion=120;Restaurant plate=250;Large plate=350;1 cup=150',
  plate: 'Small plate=200;Regular plate=300;Large plate=450',
};
export const ETH_CATS = [
  { v: 'injera', label: 'Injera & bread', re: /injera|ambasha|dabo(?! kolo)|kocho|kategna|chechebsa|bread/ },
  { v: 'stew', label: 'Wats & stews', re: /wat|wot|alicha|shiro(?! fitfit)|tegabino|gomen|atkilt|fasolia|bamia|shimbra|hilbet|tsebhi|zigni|minchet|dinich|kik|misir|azifa|timatim salad/ },
  { v: 'meat', label: 'Tibs & meat', re: /tibs|kitfo|gored|dulet|kurt/ },
  { v: 'plate', label: 'Firfir, combos & breakfast', re: /firfir|fitfit|beyaynetu|mahberawi|ful|genfo|ga'at|kinche|tihlo|fata|pasta|enkulal/ },
  { v: 'drink', label: 'Coffee & drinks', re: /coffee|macchiato|shai|spris|atmit|tej|tella|telba|besso/ },
  { v: 'snack', label: 'Snacks & extras', re: /./ },
];
function parseEth() {
  return ETH.trim().split('\n').map(line => {
    const [name, cal, p, c, f, fiber, sugar, sodium, sv, aka] = line.split('|');
    const lname = name.toLowerCase();
    const cat = ['plate', 'meat', 'stew', 'injera', 'drink', 'snack'].map(v => ETH_CATS.find(c => c.v === v)).find(c => c.re.test(lname)).v;
    const own = (sv || '').split(';').filter(Boolean);
    const std = (ETH_PORTIONS[cat] || '').split(';').filter(Boolean).filter(x => !own.some(o => o.split('=')[1] === x.split('=')[1] && o.split('=')[0].toLowerCase().includes(x.split('=')[0].toLowerCase().split(' ').pop())));
    const servings = [...own, ...std].map(s => { const [label, g] = s.split('='); return { label: `${label} (${g} g)`, g: Number(g) }; })
      .filter((x, i, a) => a.findIndex(y => y.label === x.label) === i);
    return { key: `eth:${lname.replace(/[^a-z0-9]+/g, '-')}`, name, brand: 'Ethiopian', cat, aka: aka || '', per100: { cal: +cal, p: +p, c: +c, f: +f, fiber: +fiber, sugar: +sugar, sodium: +sodium }, servings, source: 'Common' };
  });
}
export const ETHIOPIAN = parseEth();
export const COMMON = [...parseBase(), ...ETHIOPIAN];

const norm = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
function matchScore(food, words) {
  const n = norm(food.name + ' ' + (food.brand || '') + ' ' + (food.aka || ''));
  let s = 0;
  for (const w of words) { if (!n.includes(w)) return -1; s += n.startsWith(w) ? 3 : 1; }
  return Math.max(0, s - food.name.length / 40);
}

export function customFoodsAsFoods() {
  return list('foods').map(f => ({ ...f, key: `cust:${f.id}`, source: 'My foods' }));
}
// Custom foods that people you follow (or who follow you, or share a challenge) made and shared.
const FF = 'pf:ffoods';
export function friendFoodsAsFoods() {
  let d = null; try { d = JSON.parse(localStorage.getItem(FF) || 'null'); } catch { }
  const mine = new Set(list('foods').map(f => norm(f.name)));
  return (d?.foods || []).filter(f => !mine.has(norm(f.name))).map(f => ({ ...f, key: `ff:${f.byId}:${f.id}`, brand: f.brand ? `${f.brand} · ${f.by}` : `by ${f.by}`, source: 'Friends' }));
}
let ffBusy = false;
export async function refreshFriendFoods(force = false) {
  if (ffBusy || !getAuth() || !navigator.onLine) return;
  let d = null; try { d = JSON.parse(localStorage.getItem(FF) || 'null'); } catch { }
  if (!force && d && Date.now() - d.at < 20 * 60e3) return;
  ffBusy = true;
  try { const r = await apiFetch('/api/friends/foods'); localStorage.setItem(FF, JSON.stringify({ at: Date.now(), foods: r.foods || [] })); } catch { }
  ffBusy = false;
}
export function recipesAsFoods() {
  return list('recipes').map(r => recipeFood(r)).filter(Boolean);
}
export function recipeFood(r) {
  const grams = r.items.reduce((a, it) => a + (it.grams || 0), 0);
  const tot = {};
  for (const it of r.items) for (const k of NKEYS) if (it.food.per100?.[k] != null) tot[k] = (tot[k] || 0) + it.food.per100[k] * it.grams / 100;
  if (!grams) return null;
  const totalWeight = r.cookedWeight || grams;
  const per100 = {};
  for (const k in tot) per100[k] = tot[k] / totalWeight * 100;
  const servingG = totalWeight / (r.servings || 1);
  return { key: `rec:${r.id}`, name: r.name, brand: 'Recipe', per100, servings: [{ label: `1 serving (${Math.round(servingG)} g)`, g: servingG }, { label: `Whole recipe (${Math.round(totalWeight)} g)`, g: totalWeight }], source: 'Recipe' };
}

export function localSearch(q) {
  const words = norm(q).split(/\s+/).filter(Boolean);
  const pool = [...recipesAsFoods(), ...customFoodsAsFoods(), ...friendFoodsAsFoods(), ...(S().recents?.list || []), ...COMMON];
  const seen = new Set();
  return pool.map(f => ({ f, s: matchScore(f, words) + (f.source === 'Recipe' || f.source === 'My foods' ? 2 : f.source === 'Friends' ? 1 : 0) }))
    .filter(x => x.s >= 0)
    .sort((a, b) => b.s - a.s)
    .map(x => x.f)
    .filter(f => { if (seen.has(f.key)) return false; seen.add(f.key); return true; })
    .slice(0, 25);
}

export async function onlineSearch(q) {
  const r = await apiFetch(`/api/food/search?q=${encodeURIComponent(q)}`);
  return r.results || [];
}
export async function barcodeLookup(code) {
  const mine = customFoodsAsFoods().find(f => f.barcode === code) || friendFoodsAsFoods().find(f => f.barcode === code);
  if (mine) return mine;
  try { return (await apiFetch(`/api/food/barcode/${code}`)).food; }
  catch (e) { if (e.status === 404) return null; throw e; }
}

// Scale per-100g values to an amount in grams.
export function scale(per100, grams) {
  const n = {};
  for (const k of NKEYS) if (per100?.[k] != null) n[k] = per100[k] * grams / 100;
  return n;
}
export const UNITS = [{ label: 'g', g: 1 }, { label: 'oz', g: 28.3495 }, { label: 'lb', g: 453.592 }, { label: 'ml', g: 1 }, { label: 'cup', g: 240 }, { label: 'tbsp', g: 15 }, { label: 'tsp', g: 5 }];
export function unitOptions(food) {
  const opts = (food.servings || []).map(s => ({ label: s.label, g: s.g, serving: true }));
  return [...opts, ...UNITS.filter(u => u.label !== 'cup' && u.label !== 'tbsp' && u.label !== 'tsp' || !opts.length)];
}
// A slim copy of a food for storing in entries and recents.
export function snapshot(f) {
  return { key: f.key, name: f.name, brand: f.brand, per100: f.per100, servings: (f.servings || []).slice(0, 6), source: f.source, barcode: f.barcode };
}
