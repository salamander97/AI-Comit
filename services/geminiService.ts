import { GoogleGenAI, Type } from "@google/genai";
import { ComicInputs, GeneratedPage, DialogueDensity, PageNumberPosition, CoverPageType } from "../types";

// Module-level variable to store the user's API key
let userApiKey: string | null = null;
const MASTER_CONTEXT_KEY = 'comic_master_visual_context';

export const setGeminiApiKey = (key: string) => {
  userApiKey = key;
  // Persist to localStorage for redundancy
  if (typeof window !== 'undefined') {
    localStorage.setItem('gemini_api_key', key);
  }
};

// Initialize Gemini Client
const getAiClient = () => {
  // 1. Check in-memory user key
  let apiKey = userApiKey;

  // 2. Check localStorage (useful if module reloaded or persisted)
  if (!apiKey && typeof window !== 'undefined') {
    apiKey = localStorage.getItem('gemini_api_key');
  }

  // 3. Fallback to env var (Build time injected)
  if (!apiKey) {
    try {
      // @ts-ignore - Vite/Bundler replaces this
      apiKey = process.env.API_KEY;
    } catch (e) {
      // process is not defined, ignore
    }
  }
  
  if (!apiKey) {
    throw new Error("API Key is missing. Please enter your Gemini API Key.");
  }
  return new GoogleGenAI({ apiKey });
};

export interface RawPageData {
  pageNumber: number;
  content: string;
}

// --- Context Management Helpers ---

export const clearMasterVisualContext = () => {
  if (typeof window !== 'undefined') {
    localStorage.removeItem(MASTER_CONTEXT_KEY);
  }
};

const saveMasterVisualContext = (context: string) => {
  if (typeof window !== 'undefined' && context && context.trim().length > 0) {
    console.log("Saving Master Visual Context to LocalStorage");
    localStorage.setItem(MASTER_CONTEXT_KEY, context);
  }
};

const getMasterVisualContext = (): string | null => {
  if (typeof window !== 'undefined') {
    return localStorage.getItem(MASTER_CONTEXT_KEY);
  }
  return null;
};

/**
 * Extracts the visual context block from a script page content.
 * Looks for content between "VISUAL CONTEXT" and the first separator line.
 */
const extractContextFromContent = (content: string): string => {
  // Regex to capture from "VISUAL CONTEXT" down to the separator line
  const match = content.match(/(VISUAL CONTEXT[\s\S]*?)(?=-{3,}|Tên Truyện|Trang \d+)/i);
  if (match && match[1]) {
    return match[1].trim();
  }
  // Fallback: return first 1000 chars if structure is weird
  return content.substring(0, 1000);
};

const getDensityInstruction = (density: DialogueDensity) => {
  switch (density) {
    case DialogueDensity.MINIMAL:
      return "DIALOGUE RULE: EXTREMELY MINIMAL. Rely almost entirely on visual storytelling, SFX, and action. Max 1-2 speech bubbles per page.";
    case DialogueDensity.LOW:
      return "DIALOGUE RULE: LOW. Keep dialogue concise and sparse. Focus on visuals. Use short sentences.";
    case DialogueDensity.NORMAL:
      return "DIALOGUE RULE: HIGH DENSITY / FULL SCRIPT. This is a dialogue-heavy script. Characters MUST engage in detailed, back-and-forth conversations. Do not summarize speech. Every panel with characters should have 1-3 dialogue bubbles. Ensure emotional depth and plot progression through words.";
    default:
      return "DIALOGUE RULE: STANDARD.";
  }
};

const cleanJsonText = (text: string): string => {
  let clean = text.trim();
  // Remove markdown code blocks if present
  if (clean.startsWith('```json')) {
    clean = clean.substring(7);
  } else if (clean.startsWith('```')) {
    clean = clean.substring(3);
  }
  
  if (clean.endsWith('```')) {
    clean = clean.substring(0, clean.length - 3);
  }
  return clean.trim();
};

/**
 * Analyzes an uploaded character image and returns a detailed physical description.
 */
export const analyzeCharacterReference = async (base64Image: string, language: string): Promise<string> => {
  const ai = getAiClient();
  
  // Updated prompt for Super Detail
  const prompt = `
    Analyze this character image in EXTREME DETAIL (Super Detailed Mode).
    Create a comprehensive visual profile suitable for a consistent AI image generation pipeline.
    
    REQUIRED DETAILS:
    1. **Face & Hair**: Exact hair color (e.g., "Platinum Blonde" not just "Blonde"), hair style (texture, length, parting), eye shape & color, skin tone, facial structure (sharp, round), distinctive marks (scars, moles, makeup).
    2. **Body**: Build, height hint, posture.
    3. **Outfit (Top to Bottom)**: Detailed breakdown of clothing. Include specific textures (e.g., "matte leather", "distressed denim"), patterns, and EXACT COLORS (e.g., "Crimson Red", "Navy Blue").
    4. **Accessories**: Glasses, jewelry, belts, gloves, weapons.
    
    Output Language: ${language}
    Format: A single, dense, highly descriptive paragraph. Do not use bullet points.
  `;

  try {
    const cleanBase64 = base64Image.includes('base64,') 
      ? base64Image.split('base64,')[1] 
      : base64Image;

    const response = await ai.models.generateContent({
      model: 'gemini-3-pro-preview', // Multimodal model
      contents: {
        parts: [
          { inlineData: { mimeType: 'image/png', data: cleanBase64 } },
          { text: prompt }
        ]
      }
    });

    return response.text || "Could not analyze image.";
  } catch (error) {
    console.error("Character Analysis Error:", error);
    throw error;
  }
};

/**
 * Generates a character design sheet based on description and style.
 */
export const generateCharacterDesign = async (description: string, style: string): Promise<string> => {
    const ai = getAiClient();
    
    const prompt = `
    Character Design Sheet Generation.
    
    DESCRIPTION:
    ${description}
    
    ART STYLE: ${style}
    
    INSTRUCTIONS:
    - Create a full-body character reference sheet.
    - Neutral standing pose or dynamic hero pose.
    - Clear white or simple neutral background (character sheet style).
    - High quality, consistent lighting.
    - Focus on showing the outfit, face, and key details clearly.
    `;
    
    try {
        const response = await ai.models.generateContent({
            model: 'gemini-3-pro-image-preview',
            contents: { parts: [{ text: prompt }] },
            config: {
                imageConfig: {
                    aspectRatio: "1:1", // Square for character icons
                    imageSize: "1K"
                }
            }
        });
        
        const image = extractImageFromResponse(response);
        if (!image) throw new Error("No character image generated.");
        return image;
        
    } catch (error: any) {
        // Fallback to Flash if Pro fails
        console.warn("Gemini 3 Pro Character Gen failed, trying Flash...", error);
         try {
            const response = await ai.models.generateContent({
                model: 'gemini-2.5-flash-image',
                contents: { parts: [{ text: prompt }] },
                config: {
                    imageConfig: {
                        aspectRatio: "1:1"
                    }
                }
            });
            const image = extractImageFromResponse(response);
            if (!image) throw new Error("No character image generated (Flash fallback).");
            return image;
        } catch (fallbackError) {
            console.error("Character Generation Failed:", fallbackError);
            throw fallbackError;
        }
    }
};

/**
 * Generates the comic script based on user inputs.
 */
export const generateComicScript = async (
  inputs: ComicInputs,
  onProgress?: (count: number) => void
): Promise<RawPageData[]> => {
  const ai = getAiClient();
  
  // 1. Clear old context on new generation
  clearMasterVisualContext();

  const densityInstruction = getDensityInstruction(inputs.dialogueDensity);
  
  // Cover Page Logic
  const hasFrontCover = inputs.coverPageType === CoverPageType.START || inputs.coverPageType === CoverPageType.BOTH;
  const hasBackCover = inputs.coverPageType === CoverPageType.END || inputs.coverPageType === CoverPageType.BOTH;
  const backCoverPageNum = inputs.pageCount + 1;

  // Logic to handle Manual Visual Context vs Uploaded Character References
  let visualContextInstruction = "";
  let initialContextString = ""; 

  if (inputs.existingVisualContext && inputs.existingVisualContext.trim().length > 0) {
     // PRIORITY 1: User manually provided a FULL context block
     initialContextString = inputs.existingVisualContext;
     visualContextInstruction = `
    [CRITICAL INSTRUCTION: ESTABLISHED VISUAL CONTEXT]
    The user has provided an EXISTING VISUAL CONTEXT.
    1. **STRICT VISUAL CONSISTENCY**: Use these descriptions EXACTLY. Do NOT redesign.
    2. **SOURCE OF TRUTH**:
    """
    ${inputs.existingVisualContext}
    """
     `;
     saveMasterVisualContext(initialContextString);

  } else if (inputs.characters.length > 0) {
     // PRIORITY 2: Derived from uploaded images/profiles (Seed Data)
     visualContextInstruction = `
    [SEED CHARACTER DATA PROVIDED]
    The user has provided the following character drafts. 
    Your task is to **EXPAND** these into SUPER DETAILED VISUAL PROFILES in the "VISUAL CONTEXT" section of Page 1/Cover.
    
    SEED DATA:
${inputs.characters.map((c, i) => `   ${i+1}. NAME: ${c.name}
      INPUT DESCRIPTION: ${c.description}
`).join('\n')}
   
   - **ACTION REQUIRED**: Take the "Input Description" above and FLESH IT OUT. 
   - Add specific details about textures, specific color shades (Hex-like precision), fabric types, and facial features if missing.
   - The goal is to create a "Visual Bible" that will be consistent for the rest of the book.
     `;

  } else {
     // PRIORITY 3: Creative Freedom
     visualContextInstruction = `
     NO SPECIFIC CHARACTER REFERENCES PROVIDED. 
     **CREATE SUPER DETAILED ORIGINAL CHARACTERS.**
     Define their appearance in the "VISUAL CONTEXT" section of the first page.
     Include: Hairstyle, specific hair color, eye color, skin texture, detailed outfit breakdown, accessories.
     `;
  }

  const frontCoverInstruction = hasFrontCover 
    ? `
    FRONT COVER INSTRUCTION (MANDATORY):
    - You MUST generate a "Page 0" which acts as the Front Cover.
    - This is the FIRST object in the JSON array.
    ` 
    : 'Do not generate a Page 0.';

  const backCoverInstruction = hasBackCover
    ? `
    BACK COVER INSTRUCTION (MANDATORY):
    - You MUST generate a final page (Page ${backCoverPageNum}) which acts as the Back Cover.
    `
    : '';

  const systemInstruction = `
    You are a world-class comic writer and art director. Your expertise includes multi-dimensional thinking, rigorous logic, and a highly rational approach to story and visual design.
    
    TASK:
    Write a comic script based on the user's prompt.
    Core Story Length: ${inputs.pageCount} pages.
    
    PACING & NUMBERING RULES:
    1. **SEQUENTIALITY**: Pages MUST be numbered 1, 2, 3... sequentially. NEVER skip numbers.
    2. **PACING**: You must write EXACTLY ${inputs.pageCount} script pages. Do NOT rush the story. If the plot is simple, expand on atmosphere, character reactions, and detailed visual panels to fill the page count.
    3. **COMPLETENESS**: Do NOT summarize multiple pages into one. Each page is a distinct unit of time and action.
    
    ${visualContextInstruction}
    
    ${frontCoverInstruction}
    ${backCoverInstruction}
    
    ---------------------------------------------------------
    *** CRITICAL VISUAL CONTEXT PROTOCOL: SUPER DETAIL ***
    ---------------------------------------------------------
    1. **THE MASTER VISUAL BIBLE**: The "VISUAL CONTEXT" section generated on the first page (Page 0 or 1) is the IMMUTABLE MASTER RECORD.
    2. **HIGH FIDELITY**: Do not use vague terms like "blue shirt". Use "navy blue tactical turtleneck with reinforced kevlar pads".
    3. **STRUCTURE**: For each character in the VISUAL CONTEXT, you must use this structure:
       - Name (Age, Gender)
       - **Face**: [Hair style/color, Eye color, facial features, expressions]
       - **Physique**: [Body type, height, skin tone]
       - **Outfit**: [Detailed clothing breakdown, colors, textures, footwear]
       - **Accessories**: [Weapons, jewelry, carried items]
    4. **CONSISTENCY**: For every subsequent page, you MUST **COPY AND PASTE** this detailed definition WORD-FOR-WORD from the Master Record. 
       - **NEVER** summarize it. 
       - **NEVER** change it unless a plot event (changing room) explicitly changes it.

    LANGUAGE RULES:
    - TARGET LANGUAGE: ${inputs.language}.
    - All DIALOGUE, NARRATION, and PANEL DESCRIPTIONS must be written in ${inputs.language}.
    
    DENSITY RULES:
    ${densityInstruction}

    FORMATTING RULES:
    - The "content" field for each page MUST follow this template exactly.
    
    [TEMPLATE START]
    VISUAL CONTEXT / MÔ TẢ NHÂN VẬT (MASTER RECORD):
    - [Character Name] ([Age], [Role]):
      + Face: [Super Detailed Face Desc]
      + Physique: [Super Detailed Body Desc]
      + Outfit: [Super Detailed Outfit Desc]
    - [Environment]: [Detailed Setting]

    --------------------------------------------------
    (IF PAGE 1 OR COVER) Tên Truyện: [Story Title]
    
    Trang [PageNumber]

    Ghi chú phong cách: [Art direction]

    Tấm 1 ([Shot Type] - [Subject]):
    Hình ảnh: [Detailed visual description using the Master Record traits]
    SFX: [Sound effects]
    [Character Name]: "[Dialogue]"
    
    ...
    [TEMPLATE END]
    
    OUTPUT:
    Return a JSON array of Page objects.
  `;

  const prompt = `
    Generate the comic script now.
    Total Story Pages: ${inputs.pageCount}
    Inputs: ${inputs.prompt}
    Style: ${inputs.style}
  `;

  try {
    // Use stream to track progress
    const resultStream = await ai.models.generateContentStream({
      model: 'gemini-3-pro-preview',
      contents: prompt,
      config: {
        systemInstruction: systemInstruction,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              pageNumber: { type: Type.INTEGER },
              content: { type: Type.STRING }
            },
            required: ["pageNumber", "content"]
          }
        }
      }
    });

    let fullText = '';
    for await (const chunk of resultStream) {
        const chunkText = chunk.text;
        if (chunkText) {
            fullText += chunkText;
        }
        
        if (onProgress) {
            // Estimate progress by counting "pageNumber" occurrences in JSON
            const matches = fullText.match(/"pageNumber":/g);
            if (matches) {
                onProgress(matches.length);
            }
        }
    }

    const cleanedText = cleanJsonText(fullText);

    if (cleanedText) {
      let result = JSON.parse(cleanedText) as RawPageData[];

      // FIX: Force sequential numbering locally to prevent API hallucinations (e.g. skipping from 2 to 5)
      // This ensures the app logic remains consistent even if the AI skips numbers.
      let nextNum = hasFrontCover ? 0 : 1;
      
      // Sort by the AI's provided page number first to keep order
      result.sort((a, b) => a.pageNumber - b.pageNumber);

      // Re-assign sequential numbers
      result = result.map(p => {
         // ALSO FIX CONTENT: The AI often writes "Trang 16" in the text even if it's the 5th page generated.
         // We must Regex replace the header in the content to match our forced sequential number.
         let updatedContent = p.content.replace(/(Trang|Page)\s+\d+(?=\s|$|\n|\r)/gi, `Trang ${nextNum}`);
         
         const corrected = { ...p, pageNumber: nextNum, content: updatedContent };
         nextNum++;
         return corrected;
      });
      
      // CAPTURE MASTER CONTEXT
      if (!getMasterVisualContext() && result.length > 0) {
         const firstPageContent = result[0].content;
         const contextBlock = extractContextFromContent(firstPageContent);
         saveMasterVisualContext(contextBlock);
      }

      return result;
    }
    throw new Error("No script generated.");
  } catch (error) {
    console.error("Script Generation Error:", error);
    throw error;
  }
};

/**
 * Continues generating the comic script.
 * ENFORCES the Master Visual Context from LocalStorage.
 */
export const continueComicScript = async (
  lastPage: GeneratedPage,
  inputs: ComicInputs,
  onProgress?: (count: number) => void
): Promise<RawPageData[]> => {
  const ai = getAiClient();
  const densityInstruction = getDensityInstruction(inputs.dialogueDensity);
  const masterContext = getMasterVisualContext();

  // Determine next page range
  const startPageNum = lastPage.pageNumber + 1;
  
  const hasBackCover = inputs.coverPageType === CoverPageType.END || inputs.coverPageType === CoverPageType.BOTH;
  const backCoverPageNum = inputs.pageCount + 1;
  
  const finalTargetPage = hasBackCover ? backCoverPageNum : inputs.pageCount;

  // Guard: If we have reached the end, return empty
  if (lastPage.pageNumber >= finalTargetPage) return [];

  let contextInstruction = "";
  if (masterContext) {
      contextInstruction = `
      [CRITICAL: MASTER VISUAL CONTEXT ENFORCEMENT]
      You MUST use the following SUPER DETAILED character descriptions. 
      Do NOT look at the previous page for character designs if they differ from this Master Record. 
      This Master Record is the AUTHORITY.
      
      MASTER RECORD:
      """
      ${masterContext}
      """
      `;
  } else {
      // Fallback
      const fallbackContext = extractContextFromContent(lastPage.content);
      contextInstruction = `
      [VISUAL CONTEXT]
      """
      ${fallbackContext}
      """
      `;
  }
  
  const backCoverInstruction = hasBackCover
    ? `
    BACK COVER INSTRUCTION:
    - If you reach Page ${backCoverPageNum}, it MUST be the Back Cover (Ending Illustration).
    `
    : '';

  const systemInstruction = `
    You are a world-class comic book scriptwriter continuing a story.
    
    CONTEXT:
    - Previous Page: ${lastPage.pageNumber}
    - Target Final Page: ${finalTargetPage}
    
    CRITICAL NUMBERING & PACING RULE:
    1. **START**: The first page you generate MUST be Page ${startPageNum}.
    2. **SEQUENCE**: Followed by ${startPageNum + 1}, ${startPageNum + 2}, etc. Do NOT skip numbers.
    3. **PACING**: You must generate meaningful content for EVERY page number between ${startPageNum} and ${finalTargetPage}. Do not skip to the end. Do not fast-forward. If the scene is slow, focus on details.
    
    ${contextInstruction}
    ${backCoverInstruction}
    
    ---------------------------------------------------------
    *** CRITICAL VISUAL CONTEXT PROTOCOL: SUPER DETAIL ***
    ---------------------------------------------------------
    1. **THE MASTER VISUAL BIBLE**: The "VISUAL CONTEXT" section generated on the first page (Page 0 or 1) is the IMMUTABLE MASTER RECORD.
    2. **HIGH FIDELITY**: Do not use vague terms like "blue shirt". Use "navy blue tactical turtleneck with reinforced kevlar pads".
    3. **STRUCTURE**: For each character in the VISUAL CONTEXT, you must use this structure (Keep the bullet points and new lines):
       - Name (Age, Gender)
       - **Face**: [Hair style/color, Eye color, facial features, expressions]
       - **Physique**: [Body type, height, skin tone]
       - **Outfit**: [Detailed clothing breakdown, colors, textures, footwear]
       - **Accessories**: [Weapons, jewelry, carried items]
    4. **CONSISTENCY**: For every subsequent page, you MUST **COPY AND PASTE** this detailed definition WORD-FOR-WORD from the Master Record. 
       - **NEVER** summarize it. 
       - **NEVER** change it unless a plot event (changing room) explicitly changes it.

    LANGUAGE: ${inputs.language}
    DENSITY: ${densityInstruction}
    
    FORMATTING RULES:
    - The "content" field for each page MUST follow this template exactly.
    
    [TEMPLATE START]
    VISUAL CONTEXT / MÔ TẢ NHÂN VẬT (MASTER RECORD):
    - [Character Name] ([Age], [Role]):
      + Face: [Super Detailed Face Desc]
      + Physique: [Super Detailed Body Desc]
      + Outfit: [Super Detailed Outfit Desc]
    - [Environment]: [Detailed Setting]

    --------------------------------------------------
    
    Trang [PageNumber]

    Ghi chú phong cách: [Art direction]

    Tấm 1 ([Shot Type] - [Subject]):
    Hình ảnh: [Detailed visual description using the Master Record traits]
    SFX: [Sound effects]
    [Character Name]: "[Dialogue]"
    
    ...
    [TEMPLATE END]
    
    OUTPUT:
    Return a JSON array of Page objects.
  `;

  const prompt = `
    [LAST PAGE ENDING]:
    ...
    ${lastPage.content.slice(-500)}
    
    ACTION:
    Generate the next batch of pages starting from Page ${startPageNum}.
    Stop exactly when you reach Page ${finalTargetPage}.
    Maintain strict character consistency using the Master Record.
  `;

  try {
    // Use Stream
    const resultStream = await ai.models.generateContentStream({
      model: 'gemini-3-pro-preview',
      contents: prompt,
      config: {
        systemInstruction: systemInstruction,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              pageNumber: { type: Type.INTEGER },
              content: { type: Type.STRING }
            },
            required: ["pageNumber", "content"]
          }
        }
      }
    });

    let fullText = '';
    for await (const chunk of resultStream) {
        const chunkText = chunk.text;
        if (chunkText) {
            fullText += chunkText;
        }
        
        if (onProgress) {
             // Estimate progress by counting "pageNumber" occurrences in JSON
            const matches = fullText.match(/"pageNumber":/g);
            if (matches) {
                onProgress(matches.length);
            }
        }
    }

    const cleanedText = cleanJsonText(fullText);

    if (cleanedText) {
      let result = JSON.parse(cleanedText) as RawPageData[];
      
      // FIX: Force sequential numbering based on the requested startPageNum
      // This fixes bugs where the AI jumps from 10 to 16. We force the 16 to be 11.
      let nextNum = startPageNum;
      
      // Sort first
      result.sort((a, b) => a.pageNumber - b.pageNumber);

      result = result.map(p => {
        // Also replace the text "Trang X" to match our enforced number
        let updatedContent = p.content.replace(/(Trang|Page)\s+\d+(?=\s|$|\n|\r)/gi, `Trang ${nextNum}`);

        const corrected = { ...p, pageNumber: nextNum, content: updatedContent };
        nextNum++;
        return corrected;
      });

      return result;
    }
    return [];
  } catch (error) {
    console.error("Continue Script Error:", error);
    throw error;
  }
};

/**
 * Regenerates a SINGLE page, enforcing Master Context.
 */
export const regeneratePageScript = async (
  pageNumber: number,
  currentContent: string,
  inputs: ComicInputs,
  newDensity: DialogueDensity
): Promise<string> => {
  const ai = getAiClient();
  const densityInstruction = getDensityInstruction(newDensity);
  const masterContext = getMasterVisualContext();

  let contextPrompt = "";
  if (masterContext) {
     contextPrompt = `
     [MASTER VISUAL CONTEXT - DO NOT MODIFY]
     ${masterContext}
     
     INSTRUCTION: Ensure the rewritten page uses this EXACT Visual Context header.
     `;
  }

  const systemInstruction = `
    You are a comic script editor.
    Rewrite the script for Page ${pageNumber} ONLY.
    
    ${contextPrompt}
    
    CHANGES REQUIRED:
    1. ${densityInstruction}
    2. Maintain the original plot points.
    3. Language: ${inputs.language}.
  `;

  const prompt = `
    Original Content:
    ${currentContent}
    
    Rewrite this page with density: ${newDensity}.
    Return only the raw text.
  `;

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3-pro-preview',
      contents: prompt,
      config: {
        systemInstruction: systemInstruction,
      }
    });

    return response.text || currentContent;
  } catch (error) {
    console.error("Regenerate Page Script Error:", error);
    throw error;
  }
};

/**
 * Helper to draw page number on image
 */
const addPageNumberToImage = async (base64Image: string, labelText: string, position: PageNumberPosition): Promise<string> => {
  if (position === PageNumberPosition.NONE) return base64Image;

  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(base64Image);
        return;
      }

      // Draw original image
      ctx.drawImage(img, 0, 0);

      // Config Text
      const fontSize = Math.max(24, Math.floor(img.height * 0.025)); 
      ctx.font = `bold ${fontSize}px sans-serif`;
      ctx.textBaseline = 'bottom';
      
      const text = labelText;
      const textMetrics = ctx.measureText(text);
      const padding = fontSize; // Padding from edge

      let x = 0;
      let y = img.height - padding;

      switch (position) {
        case PageNumberPosition.BOTTOM_LEFT:
          x = padding;
          break;
        case PageNumberPosition.BOTTOM_RIGHT:
          x = img.width - textMetrics.width - padding;
          break;
        case PageNumberPosition.BOTTOM_CENTER:
          x = (img.width - textMetrics.width) / 2;
          break;
        default:
          resolve(base64Image);
          return;
      }

      // Draw outline then text
      ctx.shadowColor = "rgba(0,0,0,0.8)";
      ctx.shadowBlur = 4;
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'black';
      ctx.strokeText(text, x, y);
      
      ctx.fillStyle = 'white';
      ctx.fillText(text, x, y);

      resolve(canvas.toDataURL('image/png'));
    };
    img.onerror = reject;
    img.src = base64Image;
  });
};

export const extractImageFromResponse = (response: any): string | null => {
    let rawBase64 = '';
    let refusalText = '';

    for (const candidate of response.candidates || []) {
      if (candidate.content && candidate.content.parts) {
        for (const part of candidate.content.parts) {
          if (part.inlineData && part.inlineData.data) {
            rawBase64 = `data:${part.inlineData.mimeType};base64,${part.inlineData.data}`;
            break;
          }
          if (part.text) {
             refusalText += part.text;
          }
        }
      }
      if (rawBase64) break;
    }
    return rawBase64 || null;
};

/**
 * Generates an image for a specific page.
 */
export const generatePageImage = async (
  page: GeneratedPage, 
  globalInputs: ComicInputs
): Promise<string> => {
  const ai = getAiClient();

  const isFrontCover = page.pageNumber === 0;
  const isBackCover = (globalInputs.coverPageType === CoverPageType.END || globalInputs.coverPageType === CoverPageType.BOTH) && page.pageNumber === globalInputs.pageCount + 1;

  // 1. Prepare Content Parts
  const parts: any[] = [];
  let referenceMapping = "";

  // Filter characters that have valid base64 images
  const validRefChars = globalInputs.characters.filter(c => c.imageBase64 && c.imageBase64.includes('base64,'));

  validRefChars.forEach((char, index) => {
    const cleanBase64 = char.imageBase64!.split('base64,')[1];
    const mimeType = char.imageBase64!.split(';')[0].split(':')[1];

    parts.push({
      inlineData: {
        mimeType: mimeType,
        data: cleanBase64
      }
    });

    referenceMapping += `- [IMAGE ${index + 1}]: Corresponds to character "${char.name}". You MUST use this facial structure, hair, and key features for ${char.name}.\n`;
  });

  // 2. Construct the main Prompt
  const imagePrompt = `
    Draw a comic book page (or key scene) based on the provided script.
    
    IMPORTANT - CHARACTER CONSISTENCY & FACIAL REFERENCE:
    - Read the "VISUAL CONTEXT / MÔ TẢ NHÂN VẬT" section at the very top of the script.
    - **The Visual Context contains SUPER DETAILED descriptions. Adhere to them exactly.**
    ${validRefChars.length > 0 ? `
    - **CRITICAL: REFERENCE IMAGES PROVIDED**: 
      I have provided ${validRefChars.length} reference images above.
      ${referenceMapping}
      - BLEND these reference faces into the comic style.
      - KEEP the facial features (eyes, nose, hair shape) recognizable as the reference characters.
    ` : '- Strictly adhere to the physical descriptions in the script text.'}
    
    Style & Tech Specs:
    - Art Style: ${globalInputs.style}
    - Color Mode: ${globalInputs.colorType}
    - Visual Effects: ${globalInputs.battleEffects}
    - Font/Text Style: ${globalInputs.font} (Ensure Vietnamese text diacritics are rendered correctly if text appears).
    - Quality: Masterpiece, high detail, trending on ArtStation, 4k resolution.
    - Aspect Ratio: ${globalInputs.aspectRatio}
    
    SCRIPT CONTENT:
    ${page.content}
    
    Composition Instructions:
    - Create a multi-panel comic book layout where each panel clearly depicts the action in the script.
    - ${globalInputs.colorType === 'Black & White / Manga' ? 'High contrast, crisp black and white manga inking, screentones.' : 'Vibrant colors, dramatic cinematic lighting.'}
    ${isFrontCover ? '- This is a FRONT COVER PAGE. Make it a single, impactful full-page illustration with title composition.' : ''}
    ${isBackCover ? '- This is a BACK COVER PAGE. Make it a closing full-page illustration.' : ''}
  `;

  parts.push({ text: imagePrompt });

  let rawBase64: string | null = null;

  try {
    // ATTEMPT 1: High Quality Model
    const response = await ai.models.generateContent({
      model: 'gemini-3-pro-image-preview',
      contents: { parts },
      config: {
        imageConfig: {
            aspectRatio: globalInputs.aspectRatio, 
            imageSize: globalInputs.imageSize
        }
      }
    });
    rawBase64 = extractImageFromResponse(response);

  } catch (error: any) {
    const msg = (error?.message || JSON.stringify(error)).toLowerCase();
    
    if (msg.includes("403") || msg.includes("permission_denied") || msg.includes("404") || msg.includes("not found")) {
        console.warn("Gemini 3 Pro Image generation failed (Permission/403). Auto-falling back to Flash Image.");
        
        // ATTEMPT 2: Fallback Model
        try {
            const response = await ai.models.generateContent({
                model: 'gemini-2.5-flash-image',
                contents: { parts },
                config: {
                    imageConfig: {
                        aspectRatio: globalInputs.aspectRatio
                    }
                }
            });
            rawBase64 = extractImageFromResponse(response);
            
        } catch (fallbackError) {
            console.error("Fallback Flash Image also failed:", fallbackError);
            throw fallbackError;
        }
    } else {
        throw error;
    }
  }
    
  if (!rawBase64) {
    throw new Error("No image data found in response. The prompt may have triggered safety filters.");
  }
    
  let pageLabel = `Page ${page.pageNumber}`;
  if (isFrontCover) pageLabel = "Front Cover";
  if (isBackCover) pageLabel = "Back Cover";

  return await addPageNumberToImage(rawBase64, pageLabel, globalInputs.pageNumberPosition);
};
