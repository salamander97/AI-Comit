import { DialogueDensity, PageNumberPosition, CoverPageType } from "./types";

export const LANGUAGES = [
  'Vietnamese',
  'English',
  'Japanese',
  'Korean',
  'Chinese',
  'Spanish',
  'French'
];

export const STORY_TYPES = [
  'Default (Creative)',
  'Action / Adventure',
  'Battle / Shonen',
  'Romantic / Shoujo',
  'Funny / Comedy',
  'Horror / Thriller',
  'Slice of Life',
  'Sci-Fi / Mecha',
  'Fantasy / Isekai',
  'Mystery / Detective',
  'Dirty and vulgar',
  'Chinese Drama Short Films'
];

export const COMIC_STYLES = [
  'Seth MacFarlane (Family Guy :>)',
  'Oda Eiichiro (One Piece)',
  'Fujiko F. Fujio (Doraemon)',
  'Akira Toriyama (Dragon Ball)',
  'Marvel Comics (Modern)',
  'DC Comics (Dark)',
  'Studio Ghibli',
  'Makoto Shinkai (Scenery focus)',
  'Webtoon (Manhwa)',
  'Cyberpunk',
  'Noir',
  'Classic Disney',
  'Ukiyo-e',
  'Pixel Art',
  'Junji Ito (Master of Horror Manga)',
  'H.P. Lovecraft (Father of Cosmic Horror)',
  'Kazuo Umezu (Pioneer of Horror Manga)',
  'Shinichi Koga (Notable Horror Manga Artist)',
  'Sanpei Shirato (Pioneer of Gekiga and Ninja Horror Manga)',
  'Goseki Kojima (Legendary Samurai Manga Horror Artist)',
  'Miki Ibara (Versatile Manga Horror Artist)',
  'Chinese Drama Short Films'
];

export const CHARACTER_GEN_STYLES = [
  { id: 'manga_classic', label: 'Manga Cổ Điển (Classic Manga)' },
  { id: 'anime_modern', label: 'Anime Hiện Đại (Modern Anime)' },
  { id: 'manhwa', label: 'Webtoon Hàn Quốc (Manhwa)' },
  { id: 'western', label: 'Truyện Tranh Âu Mỹ (Western Comic)' },
  { id: 'chibi', label: 'Chibi Dễ Thương' },
  { id: 'ink_wash', label: 'Tranh Thủy Mặc (Ink Wash)' },
  { id: 'pixel', label: 'Pixel Art' },
  { id: 'cyberpunk', label: 'Cyberpunk / Sci-Fi' }
];

// Fonts that support Vietnamese Aesthetics
export const COMIC_FONTS = [
  'Anime Standard (Wild Words/Sans-serif)', // Good for general manga
  'Handwritten (Patrick Hand/Pangolin)',    // Friendly, indie feel
  'Classic Comic (Comic Sans Style)',       // Traditional western comic
  'Modern Webtoon (Clean Roboto/Open Sans)', // Digital scrolling comics
  'Cute / Rounded (Mali/Quicksand)',        // Slice of life, cute themes
  'Serif / Novel (Merriweather/Times)',     // Serious, historical, narration
  'Pixel / Retro (VT323)',                  // Game UI style
  'Brush / Calligraphy (Asian Ink)',        // Martial arts SFX
  'Horror (Scratchy/Distorted)'             // Scary themes
];

export const BATTLE_EFFECTS = [
  'None',
  'Epic Explosions',
  'Speed Lines (Anime)',
  'Gore/Dark',
  'Magical Particles',
  'Glitch Effect',
  'Full Bleed Impact',
  'Dynamic Motion Blur',
  'Psychological Horror'
];

export const ASPECT_RATIOS = [
  "1:1",
  "3:4",
  "4:3",
  "9:16",
  "16:9"
];

export const IMAGE_SIZES = [
  "1K",
  "2K",
  "4K"
];

export const DIALOGUE_DENSITIES = Object.values(DialogueDensity);
export const PAGE_NUMBER_POSITIONS = Object.values(PageNumberPosition);
export const COVER_PAGE_OPTIONS = Object.values(CoverPageType);