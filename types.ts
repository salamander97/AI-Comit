export enum ComicColorType {
  COLOR = 'Full Color',
  BW = 'Black & White / Manga',
  SKETCH = 'Rough Sketch'
}

export enum DialogueDensity {
  MINIMAL = 'Hạn chế thoại (Action Focus)',
  LOW = 'Ít thoại (Visual Focus)',
  NORMAL = 'Đầy đủ thoại (Standard)'
}

export enum PageNumberPosition {
  NONE = 'None',
  BOTTOM_LEFT = 'Bottom Left',
  BOTTOM_CENTER = 'Bottom Center',
  BOTTOM_RIGHT = 'Bottom Right'
}

export enum CoverPageType {
  NONE = 'None',
  START = 'Start',
  END = 'End',
  BOTH = 'Start - End'
}

export interface CharacterProfile {
  id: string;
  name: string;
  description: string; // Job, personality, appearance
  imageBase64?: string; // Optional visual reference
}

export interface ComicInputs {
  prompt: string;
  storyType: string;
  pageCount: number;
  coverPageType: CoverPageType;
  language: string;
  colorType: ComicColorType;
  style: string;
  font: string;
  battleEffects: string;
  aspectRatio: string;
  imageSize: string;
  dialogueDensity: DialogueDensity;
  pageNumberPosition: PageNumberPosition;
  characters: CharacterProfile[];
  existingVisualContext: string; // New optional field for manual context
  showScriptContent: boolean; // New field to toggle default script visibility
}

export interface GeneratedPage {
  id: string;
  pageNumber: number;
  content: string;      // Full text script including the Visual Context header
  imageUrl?: string;
  isGenerating: boolean;
  isRegeneratingScript: boolean;
  isEditingScript?: boolean;
  isScriptExpanded?: boolean; // UI state for collapse/expand
  imageError?: string;
}