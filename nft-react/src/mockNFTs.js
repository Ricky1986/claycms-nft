import tileImg from "./tile.jpeg";
import axieImg from "./axie-default.png";
import imageImg from "./image.png";
import alchemyImg from "./alchemy-mark-blue-gradient.png";

export const mockNFTs = [
  {
    tokenId: "mock-0",
    name: "Cosmic Ape #042",
    description: "A rare cosmic ape drifting through the digital universe.",
    price: "0.15",
    series: "Astral Bloom",
    image: tileImg,
    seller: "0xMockSeller00000000000000000000000000000001",
    owner: "0xMockMarketplace0000000000000000000000000001",
  },
  {
    tokenId: "mock-1",
    name: "Axie Warrior #117",
    description: "Legendary axie warrior from the mystical lands of Lunacia.",
    price: "0.45",
    series: "Lunacia Legends",
    image: axieImg,
    seller: "0xMockSeller00000000000000000000000000000002",
    owner: "0xMockMarketplace0000000000000000000000000001",
  },
  {
    tokenId: "mock-2",
    name: "Digital Dreamscape #008",
    description: "An ethereal landscape born from generative algorithms.",
    price: "0.08",
    series: "Ethereal Forms",
    image: imageImg,
    seller: "0xMockSeller00000000000000000000000000000003",
    owner: "0xMockMarketplace0000000000000000000000000001",
  },
  {
    tokenId: "mock-3",
    name: "Alchemy Crystal #333",
    description: "A rare crystal forged in the heart of the blockchain.",
    price: "1.20",
    series: "Ethereal Forms",
    image: alchemyImg,
    seller: "0xMockSeller00000000000000000000000000000004",
    owner: "0xMockMarketplace0000000000000000000000000001",
  },
  {
    tokenId: "mock-4",
    name: "Pixel Phantom #256",
    description: "A ghost in the machine, haunting the Ethereum network.",
    price: "0.25",
    series: "Neon Drifters",
    image: tileImg,
    seller: "0xMockSeller00000000000000000000000000000005",
    owner: "0xMockMarketplace0000000000000000000000000001",
  },
  {
    // 故意不加 series：系列是选填的，这条用来验证"没有系列"时卡片和详情页不留空档
    tokenId: "mock-5",
    name: "Neon Samurai #777",
    description: "A cyberpunk warrior wielding a blade of pure light.",
    price: "0.60",
    image: axieImg,
    seller: "0xMockSeller00000000000000000000000000000006",
    owner: "0xMockMarketplace0000000000000000000000000001",
  },
];
