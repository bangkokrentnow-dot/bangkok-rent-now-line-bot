import type { Listing } from "../types.js";

function isoDaysAgo(now: Date, days: number): string {
  return new Date(now.getTime() - days * 24 * 60 * 60 * 1000).toISOString();
}

type Seed = {
  code: string;
  condoName: string;
  price: number | null;
  station: string;
  layout: string;
  sqm: string;
  status?: string;
  myPostLink?: string;
  remark?: string;
  contact?: string;
  ownerAgent?: string;
  daysAgo?: number | null;
  sourceKey?: string;
  rentedDate?: string;
};

const POSTS = {
  chewathai:
    "https://www.facebook.com/gyingyin123/posts/pfbid02R8HwU6EPHmGNv6LAiTiqrE6SZrr6L9k8ho72WGPBKCcUdne9keNuWNkxEJJ4P1VTl",
  waterford:
    "https://www.facebook.com/gyingyin123/posts/pfbid02NuKGNjtYtLyPE5TaQFrdPM1FhJxaBR85ux9wgcJgjjL9iSr64bSpk65oH9LYzsx6l",
  bearing:
    "https://www.facebook.com/gyingyin123/posts/pfbid0N2RbTX5jhWk2fYSgh67Jekt6JoWv1D9wqS8dtnonnrApFnK6e3KEo4eepErJaoQ3l",
  quintara:
    "https://www.facebook.com/gyingyin123/posts/pfbid0QyZHkLPgHucaUVtYc7ywj1f7BRYoUVDLXU89FE8yemH4qicREcdymE1t7ghWAdw8l",
  life:
    "https://www.facebook.com/gyingyin123/posts/pfbid0315LRCdnDcMi5AnoHXZRKSW37BfijGmSzBZq3iG2JiVMrWvcmRRADTavN3AyvjPpl",
  mobi:
    "https://www.facebook.com/gyingyin123/posts/pfbid02q4F8y2oDn4ZPPbCor4jKMfzrwH6mogFqphxfw5es4z8xvLw9iztwjoFmAw1U42jMl",
  rama9:
    "https://www.facebook.com/gyingyin123/posts/pfbid0dkz4B1eX9nMQNvjA1hKLoQv2pXELoHg7pi11XUKUdcWFDDGtNFEH43WJuzBtUaStl",
  soho:
    "https://www.facebook.com/gyingyin123/posts/pfbid02bHbEWvRNcUB7keJ3fFMNgbEnP1J9VAJJaTnPb4MPE5rDh7JmG8H3nBqpWhmo3kxTl",
  whizdom:
    "https://www.facebook.com/gyingyin123/posts/pfbid02tjRUCe3HxSXDrHwygVF57ySMJi92TrvNs4RC2QhrwpjM6829bGB4ULuueqshoBV6l",
  sky:
    "https://www.facebook.com/gyingyin123/posts/pfbid02yLstgyPMXtkKF2cqmMvWRDb4UxBR5rnnfCx48UVqbQnR4s7BuxbANzjhaMUyGGnpl",
  wyne:
    "https://www.facebook.com/gyingyin123/posts/pfbid0my98dsvzggPDWXopXEhf7bZcrU7xgXD5Y84AkiESQ3WTW9MwVQ7ARA6KMa7KKmnbl",
  house:
    "https://www.facebook.com/gyingyin123/posts/pfbid029e9ciavxDjJ6mYGN2LYBiwLkKG8NdYUBVTwEx3jy2uSsxXq9cABsshx2E4BApHk8l",
  noble:
    "https://www.facebook.com/gyingyin123/posts/pfbid0XshkLujuqeJehEZvs41Uqgj716KJw8uZqPkD9wxD1JgBF9VpdHG5rsPtXuWGdByhl",
  base:
    "https://www.facebook.com/gyingyin123/posts/pfbid09sukz7HcnYirse2rXFrp2Yk82GCqGord9jfdqAhjPzR1VzLz3qvfuQkwzGJ7T86xl",
  ideo93:
    "https://www.facebook.com/gyingyin123/posts/pfbid02ivmLW7Vi6cFpbBjdpCq15Ge7Byc5o32kWD3iGtoquUQsPpDrNHZnN3W8NUyUx1K9l",
};

/**
 * Public condo facts from the agency's page, with contacts removed.
 * One canary row keeps a fake owner phone and unit so tests can prove
 * customer replies never repeat them. Dates are relative to `now` so the
 * simulator stays inside the 30/60 day window.
 */
export function buildSampleListings(now: Date): Listing[] {
  const seeds: Seed[] = [
    {
      code: "BKKN-11000",
      condoName: "Ideo Mobi Sukhumvit Eastgate",
      price: 11000,
      station: "BTS Bang Na",
      layout: "Studio",
      sqm: "22",
      daysAgo: 3,
      myPostLink: POSTS.mobi,
      remark: "Never rented before.",
      sourceKey: "SAMPLE-MOBI-STUDIO",
    },
    {
      code: "BKKN-12500",
      condoName: "The Gallery Bearing",
      price: 12500,
      station: "BTS Bearing",
      layout: "1BR 1BA",
      sqm: "35",
      daysAgo: 45,
      myPostLink: POSTS.bearing,
      remark: "Older post. Hidden from customers because it is under ฿30,000 and older than 30 days.",
      sourceKey: "SAMPLE-BEARING-OLD",
    },
    {
      code: "BKKN-15000",
      condoName: "Chewathai Kaset-Nawamin",
      price: 15000,
      station: "",
      layout: "Est. 1BR 1BA",
      sqm: "29",
      daysAgo: 5,
      myPostLink: POSTS.chewathai,
      sourceKey: "SAMPLE-CHEWATHAI",
    },
    {
      code: "BKKN-15001",
      condoName: "The Base Park West Sukhumvit 77",
      price: 15000,
      station: "BTS On Nut",
      layout: "Studio",
      sqm: "26",
      daysAgo: 8,
      myPostLink: POSTS.base,
      sourceKey: "SAMPLE-BASE",
    },
    {
      code: "BKKN-16000",
      condoName: "The Sky Sukhumvit",
      price: 16000,
      station: "BTS Udom Suk",
      layout: "1BR 1BA",
      sqm: "34",
      daysAgo: 70,
      myPostLink: POSTS.sky,
      remark: "Too old for the customer list.",
      sourceKey: "SAMPLE-SKY-OLD",
    },
    {
      code: "BKKN-18000",
      condoName: "Ideo Sukhumvit 93",
      price: 18000,
      station: "BTS Bang Chak",
      layout: "",
      sqm: "",
      daysAgo: 9,
      myPostLink: POSTS.ideo93,
      remark: "Layout was not stated on the post.",
      sourceKey: "SAMPLE-IDEO93",
    },
    {
      code: "BKKN-18001",
      condoName: "Whizdom Connect Sukhumvit",
      price: 18000,
      station: "BTS Punnawithi",
      layout: "1BR 1BA",
      sqm: "30",
      daysAgo: 6,
      myPostLink: POSTS.whizdom,
      sourceKey: "SAMPLE-WHIZDOM",
    },
    {
      code: "BKKN-19000",
      condoName: "Quintara Phume Sukhumvit 39",
      price: 19000,
      station: "BTS Phrom Phong",
      layout: "Est. 1BR 1BA",
      sqm: "",
      daysAgo: 2,
      myPostLink: POSTS.quintara,
      remark: "Rent includes monthly maid cleaning.",
      sourceKey: "SAMPLE-QUINTARA",
    },
    {
      code: "BKKN-20000",
      condoName: "Wyne by Sansiri",
      price: 20000,
      station: "BTS Phra Khanong",
      layout: "1BR 1BA",
      sqm: "40",
      daysAgo: 12,
      myPostLink: POSTS.wyne,
      sourceKey: "SAMPLE-WYNE",
    },
    {
      code: "BKKN-20001",
      condoName: "Soho Bangkok Ratchada",
      price: 20000,
      station: "MRT Huai Khwang",
      layout: "Studio",
      sqm: "26",
      daysAgo: 1,
      myPostLink: "",
      remark: "No Facebook Page post yet, so customers cannot see it.",
      sourceKey: "SAMPLE-SOHO-NOLINK",
    },
    {
      code: "BKKN-25000",
      condoName: "Life One Wireless",
      price: 25000,
      station: "BTS Phloen Chit",
      layout: "1BR 1BA",
      sqm: "35",
      daysAgo: 4,
      myPostLink: POSTS.life,
      ownerAgent: "CANARY-OWNER",
      contact: "099-000-0000",
      remark: "Room 12/345. Foreigners welcome.",
      sourceKey: "SAMPLE-LIFE-CANARY",
    },
    {
      code: "BKKN-29000",
      condoName: "Noble Form Thonglor",
      price: 29000,
      station: "BTS Thong Lo",
      layout: "Est. 1BR 1BA",
      sqm: "33",
      daysAgo: 7,
      myPostLink: POSTS.noble,
      sourceKey: "SAMPLE-NOBLE",
    },
    {
      code: "BKKN-32000",
      condoName: "Waterford Park Sukhumvit 53",
      price: 32000,
      station: "BTS Thong Lo",
      layout: "2BR 2BA",
      sqm: "80",
      daysAgo: 40,
      myPostLink: POSTS.waterford,
      remark: "Above ฿30,000, so a post up to 60 days old can still be shown.",
      sourceKey: "SAMPLE-WATERFORD",
    },
    {
      code: "BKKN-55000",
      condoName: "Ideo Rama 9 - Asoke",
      price: 55000,
      station: "MRT Phra Ram 9",
      layout: "2BR 2BA",
      sqm: "70",
      daysAgo: 15,
      myPostLink: POSTS.rama9,
      sourceKey: "SAMPLE-RAMA9",
    },
    {
      code: "BKKN-60000",
      condoName: "Masterpiece Rama 9",
      price: 60000,
      station: "ARL Hua Mak",
      layout: "3BR 4BA",
      sqm: "241",
      daysAgo: 11,
      myPostLink: POSTS.house,
      remark: "Detached house. Foreigners welcome.",
      sourceKey: "SAMPLE-HOUSE",
    },
    {
      code: "BKKN-10000",
      condoName: "Regent Home Bangna",
      price: 10000,
      station: "BTS Bang Na",
      layout: "",
      sqm: "",
      status: "Rented",
      daysAgo: 2,
      myPostLink: POSTS.bearing,
      rentedDate: isoDaysAgo(now, 2).slice(0, 10),
      sourceKey: "SAMPLE-RENTED",
    },
    {
      code: "BKKN-13500",
      condoName: "Ideo Mobi Sukhumvit Eastgate",
      price: 13500,
      station: "BTS Bang Na",
      layout: "1BR 1BA",
      sqm: "30.5",
      daysAgo: null,
      myPostLink: POSTS.mobi,
      remark: "No post date, so it stays visible while it is Available and posted.",
      sourceKey: "SAMPLE-UNDATED",
    },
  ];

  return seeds.map((seed) => ({
    code: seed.code,
    condoName: seed.condoName,
    price: seed.price,
    station: seed.station,
    layout: seed.layout,
    sqm: seed.sqm,
    ownerAgent: seed.ownerAgent || "Owner",
    status: seed.status || "Available",
    myPostLink: seed.myPostLink || "",
    originalLink: "",
    contact: seed.contact || "",
    remark: seed.remark || "",
    video: "",
    photoUrl: "",
    sourceKey: seed.sourceKey || seed.code,
    rentedDate: seed.rentedDate || "",
    postedAt: seed.daysAgo == null ? null : isoDaysAgo(now, seed.daysAgo),
  }));
}
