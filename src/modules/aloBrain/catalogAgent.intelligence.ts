import {
  normalizeCatalogText as norm,
  classifyCatalogProduct,
  canonicalCatalogBrand,
  type CatalogProduct
} from "./catalogAgent.engine.js";

export const INTELLIGENCE_VERSION = "V4728";

type Route = {
  category: string;
  collection: string;
  subcategory: string;
  reason: string;
};

function route(
  category:string,
  collection:string,
  subcategory:string,
  reason:string
):Route{
  return {category,collection,subcategory,reason};
}

export function intelligentClassification(
  product:CatalogProduct
):Route|null{

  const title=norm(product.title);
  const type=norm(product.productType);
  const collections=new Set(product.collections);

  // Manual decisions remain authoritative.

  if(product.subcategory?.trim()){
    return classifyCatalogProduct(product);
  }

  // Recognize own box products.
  // Candy Mystery flavours are not Mystery Boxes.

  if(
    /^alo (drink|snack|mix|mystery) box\b/
    .test(title)
  ){

    return route(
      "Mystery",
      "mystery-box",
      "Mystery",
      "ALO_BOX_IDENTITY"
    );

  }

  if(/^alo bundle\b/.test(title)){

    return route(
      "Bundles",
      "bundles",
      "Bundles",
      "ALO_BUNDLE_IDENTITY"
    );

  }



  // ALO_V4731_PRODUCT_FORM_PRIORITY

  const identity=title+" "+type;

  const isDrink=
    /^drinks\b/.test(type)
    || /^(soft drinks?|softdrinks?|eistee|limonade)$/.test(type)
    || /^hata(?:kosen)? ramune\b/.test(title)
    || /^mogu mogu\b/.test(title)
    || /^ramune\b/.test(title);

  if(isDrink){

    if(
      /^hata(?:kosen)? ramune\b/.test(title)
      || /^ramune\b/.test(title)
      || /^mogu mogu\b/.test(title)
    ){
      return route(
        "Drinks","drinks","Softdrinks",
        "BEVERAGE_IDENTITY_PRIORITY"
      );
    }

  }

  if(!isDrink){

    if(
      /\bfreeze dried\b|\bgefriergetrocknet\b|\bchaos candy freezes\b/
      .test(identity)
    ){
      return route(
        "Sweets","sweets-candys","Freeze Dried",
        "FREEZE_DRIED_FORM"
      );
    }

    if(/\bpopcorn\b/.test(identity)){
      return route(
        "Snacks","snacks-1","Popcorn",
        "POPCORN_FORM"
      );
    }

    if(
      /\bpocky\b|\bwafer rolls?\b|\bcoated sticks\b/
      .test(identity)
    ){
      return route(
        "Snacks","snacks-1","Gebäck",
        "BAKERY_STICK_FORM"
      );
    }

    if(
      /\bcookies?\b|\bbiscuits?\b/
      .test(title)
      && !/\bpeanut butter cup\b/.test(title)
    ){
      return route(
        "Snacks","snacks-1","Cookies",
        "COOKIE_FORM_PRIORITY"
      );
    }

    if(
      /\bcastella\b|\bcakes?\b|\bfluffy bread\b|\bsussgeback\b/
      .test(identity)
    ){
      return route(
        "Snacks","snacks-1","Gebäck",
        "BAKERY_FORM_PRIORITY"
      );
    }

    if(
      /\bcoated peanuts\b|\balmonds?\b|\berdnusse\b/
      .test(identity)
    ){
      return route(
        "Snacks","snacks-1","Nüsse",
        "NUT_FORM_PRIORITY"
      );
    }

    if(
      /\bmochi\b/.test(title)
      && !/\bflavour\b.*\bdrink\b/.test(identity)
    ){
      return route(
        "Snacks","snacks-1","Mochi",
        "MOCHI_FORM_PRIORITY"
      );
    }

    if(
      /^reese s\b/.test(title)
      && /\bcup\b|\bchocolate\b|\boreo\b/.test(title)
    ){
      return route(
        "Schokolade",
        "alo-builder-schokolade",
        "Schokolade",
        "CHOCOLATE_CUP_FORM"
      );
    }

  }

  // ALO_V4729_PRODUCT_FORMS

  const combined=title+" "+type;

  if(
    /\bkartoffelchips\b|\bcheetos\b|\blay s\b|\blays\b|\bcorn snacks\b/
    .test(combined)
    || /^el sabor nacho\b/.test(title)
  ){
    return route(
      "Snacks","snacks-1","Chips",
      "CRISPY_SNACK_FORM"
    );
  }

  if(
    /\bkinder joy\b|\bkinder schoko bons\b|\buberraschungsei\b/
    .test(combined)
  ){
    return route(
      "Schokolade",
      "alo-builder-schokolade",
      "Schokolade",
      "CHOCOLATE_CONFECTIONERY"
    );
  }

  if(
    /\bschokoladenriegel\b|\bcerealienriegel\b|\bcereal bar\b/
    .test(combined)
    || /^mars\b/.test(title)
  ){
    return route(
      "Riegel","alo-builder-riegel","Riegel",
      "BAR_PRODUCT_FORM"
    );
  }

  if(
    /\bsussgeback\b|\bkuchen\b|\bcastella\b/
    .test(combined)
  ){
    return route(
      "Snacks","snacks-1","Gebäck",
      "BAKERY_PRODUCT_FORM"
    );
  }

  if(
    /\bfruhstuckscerealien\b/.test(type)
  ){
    return route(
      "Snacks","snacks-1","Cerealien",
      "CEREAL_PRODUCT_FORM"
    );
  }

  if(
    /\bpastillen\b/.test(type)
    || /^fisherman s friend\b/.test(title)
  ){
    return route(
      "Sweets","sweets-candys","Candy",
      "LOZENGE_PRODUCT_FORM"
    );
  }

  if(
    /\bfruchtsaftgetranke\b|\bfruchtsaftcocktail\b/
    .test(combined)
  ){
    return route(
      "Drinks","drinks","Säfte",
      "FRUIT_DRINK_CONTEXT"
    );
  }

  if(
    /^dr pepper\b/.test(title)
    || /\bkohlensaurehaltiges erfrischungsgetrank\b/
       .test(type)
  ){
    return route(
      "Drinks","drinks","Softdrinks",
      "CARBONATED_DRINK_CONTEXT"
    );
  }

  if(
    collections.has("energy-drinks")
    && /\bgonrgy\b|\bredbull\b|\bred bull\b|\bmonster\b/
       .test(title)
  ){
    return route(
      "Drinks","drinks","Energy",
      "ENERGY_PRODUCT_CONTEXT"
    );
  }

  // Context-sensitive drinks.

  if(
    collections.has("drinks")||
    /^drinks\b/.test(type)||
    /^(soft drinks?|softdrinks?|eistee|limonade|energy drinks?)$/
    .test(type)
  ){

    if(
      /\benergy\b|\bred bull\b|\bmonster\b|\bg fuel\b/
      .test(title+" "+type)
    ){
      return route(
        "Drinks","drinks","Energy",
        "DRINK_ENERGY_CONTEXT"
      );
    }

    if(
      /\bbratee\b|\beistee\b|\biced tea\b|\bice tea\b|\bgreen tea\b|\bsweet tea\b/
      .test(title+" "+type)||
      collections.has("eistee")
    ){
      return route(
        "Drinks","drinks","Eistee",
        "DRINK_TEA_CONTEXT"
      );
    }

    if(/\bmate\b/.test(title+" "+type)){
      return route(
        "Drinks","drinks","Mate",
        "DRINK_MATE_CONTEXT"
      );
    }

    if(
      /\bjarritos\b|\bcalypso\b|\blimonade\b|\blemonade\b/
      .test(title+" "+type)
    ){
      return route(
        "Drinks","drinks","Limonaden",
        "DRINK_LEMONADE_CONTEXT"
      );
    }

    if(
      /\bjuice\b|\bsaft\b|\bsafte\b/
      .test(type)
    ){
      return route(
        "Drinks","drinks","Säfte",
        "DRINK_JUICE_CONTEXT"
      );
    }

    if(
      /\bmilk drink\b|\bmilchgetrank\b/
      .test(type)
    ){
      return route(
        "Drinks","drinks","Milchgetränke",
        "DRINK_MILK_CONTEXT"
      );
    }

    if(
      /\bsoft drinks?\b|\bsoftdrinks?\b/
      .test(type)
    ){
      return route(
        "Drinks","drinks","Softdrinks",
        "DRINK_TYPE_CONTEXT"
      );
    }

  }

  const original=
    classifyCatalogProduct(product);

  if(original)return original;

  // Additional explicit product forms.

  const rules:[RegExp,string,string,string][]=[

    [
      /\bchewy candy\b|\bsoft chews\b|\bfruit roll ups\b|\bkaubonbons?\b|\bnerds\b/,
      "Sweets","sweets-candys","Candy"
    ],

    [
      /\bfruchtgummis?\b|\bgummies\b|\bjelly\b/,
      "Sweets","sweets-candys","Fruchtgummi"
    ],

    [
      /\bwaffeln?\b|\bwafer\b|\bgeb[aä]ck\b|\bcakes?\b/,
      "Snacks","snacks-1","Gebäck"
    ],

    [
      /\bcerealien\b|\bcereals?\b/,
      "Snacks","snacks-1","Cerealien"
    ],

    [
      /\bnusse\b|\bnuts\b/,
      "Snacks","snacks-1","Nüsse"
    ],

    [
      /\btrockenfruchte\b|\bdried fruits?\b/,
      "Snacks","snacks-1","Trockenfrüchte"
    ],

    [
      /\binstant nudeln\b|\binstant noodles\b/,
      "Snacks","snacks-1","Ramen"
    ],

    [
      /\bschokoriegel\b|\bchocolate bars?\b/,
      "Riegel","alo-builder-riegel","Riegel"
    ]

  ];

  for(const [pattern,category,collection,sub] of rules){

    if(pattern.test(type+" "+title)){

      return route(
        category,collection,sub,
        "EXTENDED_PRODUCT_FORM"
      );

    }

  }

  // Unknown items remain in review.
  // No arbitrary placement.

  return null;

}

export function intelligentBrand(
  title:string,
  vendor:string
):string{

  const name=norm(title);
  const supplier=norm(vendor);

  // ALO_V4729_BRAND_IDENTITIES

  const nameBrands:[RegExp,string][]=[

    [/^lay s\b|^lays\b/,"Lay's"],
    [/^cheetos\b/,"Cheetos"],
    [/^hata\b|^ramune\b/,"Hata Ramune"],
    [/^mogu mogu\b/,"Mogu Mogu"],
    [/^dr pepper\b/,"Dr Pepper"],
    [/^redbull\b|^red bull\b/,"Red Bull"],
    [/^gonrgy\b/,"GÖNRGY"],
    [/^coca cola\b/,"Coca-Cola"],
    [/^tokimeki\b/,"Tokimeki"],
    [/^ultrapop\b/,"Ultrapop"],
    [/^snac kinger\b|^snackinger\b/,"Snackinger"],
    [/^i mei\b|^imei\b/,"I-Mei"],
    [/^el sabor\b/,"El Sabor"],
    [/^fruit roll ups\b/,"Fruit Roll-Ups"],
    [/^candy pop\b/,"Candy Pop"],
    [/^cookie pop\b/,"Cookie Pop"],
    [/^sweet16\b|^sweet 16\b/,"Sweet 16"],
    [/^tabby\b/,"Tabby"],
    [/^tonys\b|^tony s\b/,"Tonys"],
    [/^paulaner\b/,"Paulaner"],
    [/^paulberger\b/,"Paulberger"],
    [/^emyo\b/,"EMYO"],
    [/^crodo\b/,"Crodo"],
    [/^7up\b|^7 up\b/,"7UP"],
    [/^oasis\b/,"Oasis"],
    [/^kinder\b/,"Kinder"],
    [/^mars\b/,"Mars"],
    [/^durstloscher\b/,"Durstlöscher"]

  ];

  for(const [pattern,brand] of nameBrands){
    if(pattern.test(name))return brand;
  }

  const aliases:Record<string,string>={

    lays:"Lay's",
    cheetos:"Cheetos",
    hatakosen:"Hata Ramune",
    hatakosencoltd:"Hata Ramune",
    hata:"Hata Ramune",
    candyPop:"Candy Pop",
    candypop:"Candy Pop",
    tokimeki:"Tokimeki",
    ultrapop:"Ultrapop",
    snackinger:"Snackinger",
    imei:"I-Mei",
    elsabor:"El Sabor",
    sweet16:"Sweet 16",
    fruitrollups:"Fruit Roll-Ups",
    tabby:"Tabby"

  };

  const vendorKey=supplier.replace(/\s/g,"");

  if(aliases[vendorKey]){
    return aliases[vendorKey];
  }



  const brands:[RegExp,string][]=[

    [/^airheads\b/,"Airheads"],
    [/^arizona\b/,"AriZona"],
    [/^amos\b/,"Amos"],
    [/^heyyy\b/,"Heyyy"],
    [/^buldak\b|^samyang buldak\b/,"Buldak"],
    [/^toxic waste\b/,"Toxic Waste"],
    [/^chaos candy\b/,"Chaos Candy"],
    [/^sour patch\b/,"Sour Patch"],
    [/^mike ike\b|^mike and ike\b/,"Mike & Ike"],
    [/^haribo\b/,"Haribo"],
    [/^hitschies\b/,"Hitschies"],
    [/^takis\b/,"Takis"],
    [/^fanta\b/,"Fanta"],
    [/^jarritos\b/,"Jarritos"],
    [/^bratee\b/,"BraTee"],
    [/^calypso\b/,"Calypso"],
    [/^bazooka juicy drop\b|^juicy drop\b/,"Juicy Drop"],
    [/^nerds\b/,"Nerds"],
    [/^oreo\b/,"Oreo"],
    [/^red bull\b/,"Red Bull"],
    [/^monster\b/,"Monster"],
    [/^lutti\b/,"Lutti"],
    [/^bubblicious\b/,"Bubblicious"],
    [/^capri sun\b/,"Capri-Sun"],
    [/^miskets\b/,"Miskets"]

  ];

  for(const [pattern,brand] of brands){

    if(pattern.test(name))return brand;

  }

  if(/^arizona beverages\b/.test(supplier)){
    return "AriZona";
  }

  if(/^alo .*box\b/.test(name)){
    return "ALO";
  }

  if(
    !supplier||
    supplier==="alo kiosk"
  ){
    return "";
  }

  return canonicalCatalogBrand(vendor);

}

export function intelligentFacets(
  title:string,
  classification:Route|null
){

  const name=norm(title);

  const tastes=new Set<string>();
  const properties=new Set<string>();

  const sub=classification?.subcategory??"";

  const savory=[
    "Chips","Ramen","Nüsse","Pickles"
  ].includes(sub);

  const sweet=
    classification?.category==="Sweets";

  const drink=
    classification?.category==="Drinks";

  if(savory){

    const rules:[RegExp,string][]=[

      [/\bhot\b|\bspicy\b|\bscharf\b|\bchili\b/,"Scharf"],
      [/\bbbq\b|\bbarbecue\b/,"BBQ"],
      [/\bcheese\b|\bkase\b/,"Käse"],
      [/\branch\b|\bsour cream\b/,"Ranch & Cream"],
      [/\bchicken\b|\bpoulet\b/,"Poulet"],
      [/\bpaprika\b/,"Paprika"],
      [/\bonion\b|\bzwiebel\b/,"Zwiebel"],
      [/\bgarlic\b|\bknoblauch\b/,"Knoblauch"],
      [/\bcurry\b/,"Curry"],
      [/\bseafood\b|\bshrimp\b/,"Seafood"],
      [/\bsalt\b|\bsalzig\b/,"Salzig"],
      [/\bvinegar\b|\bessig\b/,"Essig"]

    ];

    for(const [pattern,value] of rules){
      if(pattern.test(name))tastes.add(value);
    }

  }else if(sweet||drink){

    const rules:[RegExp,string][]=[

      [/\bstrawberry\b|\berdbeere\b/,"Erdbeere"],
      [/\bwatermelon\b|\bwassermelone[n]?\b/,"Wassermelone"],
      [/\bmango\b/,"Mango"],
      [/\bgrape\b|\btraube[n]?\b/,"Traube"],
      [/\bpeach\b|\bpfirsich\b/,"Pfirsich"],
      [/\bapple\b|\bapfel\b/,"Apfel"],
      [/\bcherry\b|\bkirsch[e]?\b/,"Kirsche"],
      [/\bblueberry\b|\bblaubeere\b/,"Blaubeere"],
      [/\braspberry\b|\bhimbeere\b/,"Himbeere"],
      [/\blemon\b|\bzitrone\b/,"Zitrone"],
      [/\borange\b/,"Orange"],
      [/\bpineapple\b|\bananas\b/,"Ananas"],
      [/\blychee\b|\blitschi\b/,"Lychee"],
      [/\bbanana\b|\bbanane\b/,"Banane"],
      [/\bcola\b/,"Cola"],
      [/\bmint\b|\bspearmint\b|\bminze\b/,"Minze"],
      [/\btropical\b|\btropisch\b/,"Tropisch"],
      [/\bberry\b|\bberries\b|\bbeeren\b/,"Beeren"]

    ];

    for(const [pattern,value] of rules){
      if(pattern.test(name))tastes.add(value);
    }

    if(
      sweet&&
      /\bsour\b|\bsaure[n]?\b|\bsauer\b|\btoxic waste\b|\bsour patch\b/
      .test(name)
    ){
      tastes.add("Sauer");
    }

    if(
      drink&&
      /\bzero\b|\bsugar free\b|\bzuckerfrei\b/
      .test(name)
    ){
      properties.add("Zero");
    }

  }



  // ALO_V4729_ADDITIONAL_FACETS

  if(
    ["Cookies","Gebäck","Mochi","Schokolade",
     "Riegel","Trockenfrüchte","Cerealien"]
    .includes(sub)
  ){

    const dessertRules:[RegExp,string][]=[

      [/\bmango\b/,"Mango"],
      [/\bpassion\b|\bpassionsfrucht\b/,"Passionsfrucht"],
      [/\bstrawberry\b|\berdbeere\b/,"Erdbeere"],
      [/\bbanana\b|\bbanane\b/,"Banane"],
      [/\bmatcha\b/,"Matcha"],
      [/\bchocolate\b|\bschokolade\b/,"Schokolade"],
      [/\bvanilla\b|\bvanille\b/,"Vanille"],
      [/\bcaramel\b|\bkaramell\b/,"Karamell"],
      [/\bcoconut\b|\bkokos\b|\bkokosnuss\b/,"Kokos"],
      [/\bpeanut\b|\berdnuss\b/,"Erdnuss"],
      [/\bpistachio\b|\bpistazie\b/,"Pistazie"]

    ];

    for(const [pattern,value] of dessertRules){
      if(pattern.test(name))tastes.add(value);
    }

  }

  if(savory){

    if(/\bjalapeno\b|\bflamin hot\b|\bblue heat\b/.test(name)){
      tastes.add("Scharf");
    }

    if(/\bkrauterbutter\b/.test(name)){
      tastes.add("Kräuterbutter");
    }

    if(/\bpizza\b/.test(name)){
      tastes.add("Pizza");
    }

    if(/\bteriyaki\b/.test(name)){
      tastes.add("Teriyaki");
    }

  }

  if(/^alo (drink|snack|mix|mystery) box\b/.test(name)){

    const size=name.match(/\b(xs|s|m|l|xl|xxl)\b/);

    if(size){
      properties.add(size[1].toUpperCase());
    }

  }

  if(sub==="Freeze Dried"){
    properties.add("Knusprig");
  }

  return {
    tastes:[...tastes],
    properties:[...properties]
  };

}
