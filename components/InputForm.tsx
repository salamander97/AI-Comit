import React, { useRef, useState } from 'react';
import { ComicInputs, ComicColorType, DialogueDensity, PageNumberPosition, CharacterProfile } from '../types';
import { LANGUAGES, COMIC_STYLES, BATTLE_EFFECTS, ASPECT_RATIOS, IMAGE_SIZES, DIALOGUE_DENSITIES, PAGE_NUMBER_POSITIONS, STORY_TYPES, COVER_PAGE_OPTIONS, COMIC_FONTS, CHARACTER_GEN_STYLES } from '../constants';
import { analyzeCharacterReference, generateCharacterDesign } from '../services/geminiService';
import JSZip from 'jszip';

interface InputFormProps {
  inputs: ComicInputs;
  setInputs: React.Dispatch<React.SetStateAction<ComicInputs>>;
  onSubmit: () => void;
  isLoading: boolean;
  scriptProgress?: { current: number, total: number } | null;
}

export const InputForm: React.FC<InputFormProps> = ({ inputs, setInputs, onSubmit, isLoading, scriptProgress }) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const importInputRef = useRef<HTMLInputElement>(null); // Ref for zip import
  const [analyzingCharIds, setAnalyzingCharIds] = useState<Set<string>>(new Set());

  // Notification State (Replaces alert/confirm)
  const [notification, setNotification] = useState<{message: string, type: 'success' | 'error' | 'info'} | null>(null);

  // Modal State for Character Generation
  const [isCharGenModalOpen, setIsCharGenModalOpen] = useState(false);
  const [activeCharId, setActiveCharId] = useState<string | null>(null);
  const [charGenPrompt, setCharGenPrompt] = useState("");
  const [charGenStyle, setCharGenStyle] = useState(CHARACTER_GEN_STYLES[0].label);
  const [charGenImage, setCharGenImage] = useState<string | null>(null);
  const [isGeneratingChar, setIsGeneratingChar] = useState(false);
  
  const showNotification = (message: string, type: 'success' | 'error' | 'info' = 'info') => {
    setNotification({ message, type });
    // Auto hide after 4 seconds
    setTimeout(() => setNotification(null), 4000);
  };

  const handleChange = (field: keyof ComicInputs, value: any) => {
    setInputs(prev => ({ ...prev, [field]: value }));
  };

  // --- Character Management ---
  const handleAddCharacter = () => {
    if (inputs.characters.length > 12) return;
    const newChar: CharacterProfile = {
      id: Math.random().toString(36).substr(2, 9),
      name: '',
      description: '',
    };
    handleChange('characters', [...inputs.characters, newChar]);
  };

  const handleRemoveCharacter = (id: string) => {
    handleChange('characters', inputs.characters.filter(c => c.id !== id));
  };

  const handleCharacterChange = (id: string, field: keyof CharacterProfile, value: string) => {
    const updatedChars = inputs.characters.map(c => 
      c.id === id ? { ...c, [field]: value } : c
    );
    handleChange('characters', updatedChars);
  };

  const handleImageUpload = (id: string, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        handleCharacterChange(id, 'imageBase64', reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleAnalyzeCharacter = async (charId: string, base64Image: string) => {
    if (!base64Image) return;
    
    setAnalyzingCharIds(prev => new Set(prev).add(charId));
    try {
      const description = await analyzeCharacterReference(base64Image, inputs.language);
      handleCharacterChange(charId, 'description', description);
      showNotification("Đã phân tích xong nhân vật!", 'success');
    } catch (error) {
      console.error("Failed to analyze character:", error);
      showNotification("Lỗi phân tích hình ảnh. Kiểm tra API Key.", 'error');
    } finally {
      setAnalyzingCharIds(prev => {
        const next = new Set(prev);
        next.delete(charId);
        return next;
      });
    }
  };

  // --- Import / Export Logic ---
  
  const handleExportCharacters = async () => {
    if (inputs.characters.length === 0) {
      showNotification("Chưa có nhân vật nào để tải xuống.", 'info');
      return;
    }

    const zip = new JSZip();
    const imagesFolder = zip.folder("images");
    
    const metadata = inputs.characters.map(char => {
      let imageFileName = null;
      
      if (char.imageBase64 && char.imageBase64.includes(',')) {
        // Extract extension from mime type (e.g., data:image/png;base64,...)
        const mimeMatch = char.imageBase64.match(/data:([^;]+);/);
        const mimeType = mimeMatch ? mimeMatch[1] : 'image/png';
        const extension = mimeType.split('/')[1] || 'png';
        
        imageFileName = `char_${char.id}.${extension}`;
        
        // Add image to zip
        const base64Data = char.imageBase64.split(',')[1];
        if (imagesFolder) {
            imagesFolder.file(imageFileName, base64Data, { base64: true });
        }
      }

      return {
        id: char.id,
        name: char.name,
        description: char.description,
        imageFileName: imageFileName
      };
    });

    zip.file("character_data.json", JSON.stringify(metadata, null, 2));

    try {
      const content = await zip.generateAsync({ type: "blob" });
      const url = window.URL.createObjectURL(content);
      const link = document.createElement('a');
      link.href = url;
      link.download = `ComicCharacters_Backup_${Date.now()}.zip`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
      showNotification("Đã tải xuống file backup thành công!", 'success');
    } catch (error) {
      console.error("Failed to export characters", error);
      showNotification("Có lỗi khi tạo file backup.", 'error');
    }
  };

  const handleImportCharacters = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const zip = await JSZip.loadAsync(file);
      
      // 1. Parse character_data.json
      const metadataFile = zip.file("character_data.json");
      if (!metadataFile) {
        showNotification("File zip không hợp lệ: Thiếu 'character_data.json'.", 'error');
        return;
      }

      const metadataStr = await metadataFile.async("string");
      let metadata: any[];
      try {
        metadata = JSON.parse(metadataStr);
        if (!Array.isArray(metadata)) throw new Error("Format invalid");
      } catch (e) {
        showNotification("File dữ liệu bị lỗi cấu trúc JSON.", 'error');
        return;
      }

      const loadedCharacters: CharacterProfile[] = [];

      // 2. Iterate through list and reconstruct data
      for (const meta of metadata) {
        let fullBase64 = undefined;

        if (meta.imageFileName) {
          // 3. Find image in images/ folder
          // We try both with specific 'images/' prefix and without, to be safe.
          let imageFile = zip.file(`images/${meta.imageFileName}`);
          if (!imageFile) {
             // Fallback: try finding it in root if folder structure was flattened
             imageFile = zip.file(meta.imageFileName);
          }

          if (imageFile) {
             const base64Data = await imageFile.async("base64");
             
             // 4. Convert back to Base64 String
             // Determine mime type from extension
             const ext = meta.imageFileName.split('.').pop()?.toLowerCase() || 'png';
             const mimeType = (ext === 'jpg' || ext === 'jpeg') ? 'image/jpeg' : 'image/png';
             
             fullBase64 = `data:${mimeType};base64,${base64Data}`;
          }
        }

        loadedCharacters.push({
          id: meta.id || Math.random().toString(36).substr(2, 9),
          name: meta.name || '',
          description: meta.description || '',
          imageBase64: fullBase64
        });
      }

      // 5. Replace current character list
      if (loadedCharacters.length > 0) {
        // Direct update (skipping confirm dialog to avoid sandbox errors)
        handleChange('characters', loadedCharacters);
        showNotification(`Đã khôi phục thành công ${loadedCharacters.length} nhân vật!`, 'success');
      } else {
        showNotification("Không tìm thấy dữ liệu nhân vật trong file.", 'info');
      }

    } catch (error) {
      console.error("Import failed:", error);
      showNotification("Lỗi khi đọc file zip. Vui lòng thử lại.", 'error');
    } finally {
      // Reset input so same file can be selected again if needed
      if (importInputRef.current) {
        importInputRef.current.value = '';
      }
    }
  };

  // --- Character Generation Modal Handlers ---
  
  const openCharGenModal = (charId: string) => {
      setActiveCharId(charId);
      setIsCharGenModalOpen(true);
      setCharGenPrompt("");
      setCharGenImage(null);
      setCharGenStyle(CHARACTER_GEN_STYLES[0].label);
  };

  const handleGenerateCharacter = async () => {
      if (!charGenPrompt) return;
      setIsGeneratingChar(true);
      try {
          const imageBase64 = await generateCharacterDesign(charGenPrompt, charGenStyle);
          setCharGenImage(imageBase64);
      } catch (error) {
          console.error(error);
          showNotification("Lỗi tạo nhân vật. Vui lòng thử lại.", 'error');
      } finally {
          setIsGeneratingChar(false);
      }
  };

  const handleAcceptCharacter = () => {
      if (activeCharId && charGenImage) {
          const updatedChars = inputs.characters.map(c => 
            c.id === activeCharId ? { 
                ...c, 
                imageBase64: charGenImage,
                description: charGenPrompt + (c.description ? "\n" + c.description : "") 
            } : c
          );
          handleChange('characters', updatedChars);
          setIsCharGenModalOpen(false);
          showNotification("Đã cập nhật nhân vật!", 'success');
      }
  };

  return (
    <div className="bg-slate-900 p-6 rounded-xl shadow-xl border border-slate-800 mb-8 relative">
      {/* Toast Notification */}
      {notification && (
        <div className={`fixed top-6 left-1/2 transform -translate-x-1/2 z-[100] px-6 py-4 rounded-xl shadow-2xl font-bold text-white flex items-center gap-3 animate-fade-in border border-white/10 backdrop-blur-md ${
            notification.type === 'success' ? 'bg-green-600/90' : 
            notification.type === 'error' ? 'bg-red-600/90' : 'bg-blue-600/90'
        }`}>
            {notification.type === 'success' && (
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7"></path></svg>
            )}
            {notification.type === 'error' && (
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>
            )}
            <span>{notification.message}</span>
        </div>
      )}

      <h2 className="text-2xl font-bold mb-6 text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-purple-500">
        Create New Comic
      </h2>

      {/* Global Options Bar */}
      <div className="bg-slate-950/50 p-4 rounded-lg border border-slate-800 mb-6 grid grid-cols-1 sm:grid-cols-3 gap-4">
         <div>
            <label className="block text-xs font-bold text-blue-400 uppercase tracking-wider mb-1">Story Type</label>
            <select
              value={inputs.storyType}
              onChange={(e) => handleChange('storyType', e.target.value)}
              className="w-full bg-slate-900 border border-slate-700 rounded-md px-3 py-2 text-sm text-white focus:ring-1 focus:ring-blue-500"
            >
               {STORY_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
            </select>
         </div>
         <div>
            <label className="block text-xs font-bold text-blue-400 uppercase tracking-wider mb-1">Dialogue Amount</label>
            <select
              value={inputs.dialogueDensity}
              onChange={(e) => handleChange('dialogueDensity', e.target.value)}
              className="w-full bg-slate-900 border border-slate-700 rounded-md px-3 py-2 text-sm text-white focus:ring-1 focus:ring-blue-500"
            >
               {DIALOGUE_DENSITIES.map(d => <option key={d} value={d}>{d}</option>)}
            </select>
         </div>
         <div>
            <label className="block text-xs font-bold text-blue-400 uppercase tracking-wider mb-1">Page Numbering</label>
            <select
              value={inputs.pageNumberPosition}
              onChange={(e) => handleChange('pageNumberPosition', e.target.value)}
              className="w-full bg-slate-900 border border-slate-700 rounded-md px-3 py-2 text-sm text-white focus:ring-1 focus:ring-blue-500"
            >
               {PAGE_NUMBER_POSITIONS.map(p => <option key={p} value={p}>{p}</option>)}
            </select>
         </div>
      </div>
      
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
        {/* Prompt */}
        <div className="col-span-1 md:col-span-2">
          <label className="block text-sm font-medium text-slate-400 mb-2">Story Premise / Prompt</label>
          <textarea
            value={inputs.prompt}
            onChange={(e) => handleChange('prompt', e.target.value)}
            className="w-full bg-slate-950 border border-slate-700 rounded-lg p-3 text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent transition h-32 resize-none"
            placeholder="Describe your story idea here. Be specific..."
          />
        </div>

        {/* Page Count & Cover Select */}
        <div className="flex flex-col gap-4">
           <div>
              <label className="block text-sm font-medium text-slate-400 mb-2">Number of Scripts (Pages)</label>
              <input
                type="number"
                min={1}
                max={20}
                value={inputs.pageCount}
                onChange={(e) => handleChange('pageCount', parseInt(e.target.value))}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg p-3 text-white focus:ring-2 focus:ring-blue-500"
              />
           </div>
           
           <div>
              <label className="block text-sm font-medium text-slate-400 mb-2">Create Cover Page</label>
              <select
                value={inputs.coverPageType}
                onChange={(e) => handleChange('coverPageType', e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg p-3 text-white focus:ring-2 focus:ring-blue-500"
              >
                {COVER_PAGE_OPTIONS.map(opt => (
                  <option key={opt} value={opt}>{opt}</option>
                ))}
              </select>
           </div>
        </div>

        {/* Language, Color, Style, Effects, Aspect, Image Size ... */}
        <div className="grid grid-cols-1 gap-4">
           <div>
            <label className="block text-sm font-medium text-slate-400 mb-2">Language</label>
            <select
              value={inputs.language}
              onChange={(e) => handleChange('language', e.target.value)}
              className="w-full bg-slate-950 border border-slate-700 rounded-lg p-3 text-white focus:ring-2 focus:ring-blue-500"
            >
              {LANGUAGES.map(lang => (
                <option key={lang} value={lang}>{lang}</option>
              ))}
            </select>
          </div>
          <div>
             <label className="block text-sm font-medium text-slate-400 mb-2">Art Style</label>
              <select
                value={inputs.style}
                onChange={(e) => handleChange('style', e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg p-3 text-white focus:ring-2 focus:ring-blue-500"
              >
                {COMIC_STYLES.map(style => (
                  <option key={style} value={style}>{style}</option>
                ))}
              </select>
          </div>
        </div>

        {/* Additional Options */}
        <div className="md:col-span-2 grid grid-cols-2 md:grid-cols-4 gap-4">
           <div>
              <label className="block text-sm font-medium text-slate-400 mb-2">Color Format</label>
              <select
                value={inputs.colorType}
                onChange={(e) => handleChange('colorType', e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg p-3 text-white focus:ring-2 focus:ring-blue-500"
              >
                {Object.values(ComicColorType).map(type => (
                  <option key={type} value={type}>{type}</option>
                ))}
              </select>
           </div>
           <div>
              <label className="block text-sm font-medium text-slate-400 mb-2">Bubble Font Style</label>
              <select
                value={inputs.font}
                onChange={(e) => handleChange('font', e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg p-3 text-white focus:ring-2 focus:ring-blue-500"
              >
                {COMIC_FONTS.map(font => (
                  <option key={font} value={font}>{font}</option>
                ))}
              </select>
           </div>
           <div>
              <label className="block text-sm font-medium text-slate-400 mb-2">Aspect Ratio</label>
              <select
                value={inputs.aspectRatio}
                onChange={(e) => handleChange('aspectRatio', e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg p-3 text-white focus:ring-2 focus:ring-blue-500"
              >
                {ASPECT_RATIOS.map(ratio => (
                  <option key={ratio} value={ratio}>{ratio}</option>
                ))}
              </select>
           </div>
           <div>
              <label className="block text-sm font-medium text-slate-400 mb-2">Show Script Content</label>
              <select
                value={inputs.showScriptContent ? 'true' : 'false'}
                onChange={(e) => handleChange('showScriptContent', e.target.value === 'true')}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg p-3 text-white focus:ring-2 focus:ring-blue-500"
              >
                <option value="true">Yes (Expand)</option>
                <option value="false">No (Collapse)</option>
              </select>
           </div>
        </div>

         {/* Effects Row (Spans full width) */}
         <div className="md:col-span-2">
            <label className="block text-sm font-medium text-slate-400 mb-2">Visual Effects</label>
            <select
               value={inputs.battleEffects}
               onChange={(e) => handleChange('battleEffects', e.target.value)}
               className="w-full bg-slate-950 border border-slate-700 rounded-lg p-3 text-white focus:ring-2 focus:ring-blue-500"
            >
               {BATTLE_EFFECTS.map(effect => (
                  <option key={effect} value={effect}>{effect}</option>
               ))}
            </select>
         </div>

      </div>

       {/* VISUAL CONTEXT / MÔ TẢ NHÂN VẬT - OPTIONAL INPUT */}
      <div className="mb-8 border-t border-slate-800 pt-6">
        <h3 className="text-lg font-bold text-slate-300 mb-2">Story Context / Visual Consistency (Optional)</h3>
        <p className="text-xs text-slate-500 mb-2">
           If you are continuing a story (e.g. Chapter 2), paste the "VISUAL CONTEXT" from the previous script here.
           The AI will lock these character designs and continue the plot based on this context.
        </p>
        <textarea
           value={inputs.existingVisualContext}
           onChange={(e) => handleChange('existingVisualContext', e.target.value)}
           className="w-full bg-slate-950 border border-slate-700 rounded-lg p-3 text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent transition h-32 resize-none text-sm font-mono"
           placeholder="VISUAL CONTEXT / MÔ TẢ NHÂN VẬT:&#10;- Hero: Spiky blue hair, wears a red cape and golden armor.&#10;- Villain: Shadowy figure, glowing red eyes, wears a black suit.&#10;- Setting: Cyberpunk city at night."
        />
      </div>

      {/* Character References */}
      <div className="mb-8 border-t border-slate-800 pt-6">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between mb-4 gap-4">
          <div className="flex items-center gap-2">
            <h3 className="text-lg font-bold text-slate-300">Character References (Images)</h3>
            <span className="text-xs text-slate-500 bg-slate-800 px-2 py-0.5 rounded-full">{inputs.characters.length}/12</span>
          </div>
          
          {/* IMPORT / EXPORT BUTTONS */}
          <div className="flex items-center gap-2">
             <input 
                type="file" 
                accept=".zip" 
                className="hidden" 
                ref={importInputRef}
                onChange={handleImportCharacters}
             />
             
             <button
                onClick={() => importInputRef.current?.click()}
                className="flex items-center gap-2 px-3 py-1.5 text-xs font-bold text-blue-300 bg-blue-900/30 border border-blue-700/50 rounded hover:bg-blue-800/50 transition-colors"
                title="Upload Zip file containing character data and images"
             >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12"></path></svg>
                Tải lên dữ liệu
             </button>

             {inputs.characters.length > 0 && (
                <button
                    onClick={handleExportCharacters}
                    className="flex items-center gap-2 px-3 py-1.5 text-xs font-bold text-green-300 bg-green-900/30 border border-green-700/50 rounded hover:bg-green-800/50 transition-colors"
                    title="Download Zip file of all characters and metadata"
                >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"></path></svg>
                    Tải dữ liệu
                </button>
             )}
          </div>
        </div>
        
        <div className="space-y-4">
          {inputs.characters.map((char, index) => (
            <div key={char.id} className="bg-slate-950 p-4 rounded-lg border border-slate-800 flex flex-col sm:flex-row gap-4 animate-fade-in relative">
              
              <button 
                 onClick={() => handleRemoveCharacter(char.id)}
                 className="absolute top-2 right-2 text-slate-600 hover:text-red-400"
                 title="Remove Character"
              >
                 <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12"></path></svg>
              </button>

              {/* Image Upload Area */}
              <div className="shrink-0 flex flex-col gap-2 w-full sm:w-32">
                <label className="block w-full aspect-square rounded-lg overflow-hidden border-2 border-dashed border-slate-700 hover:border-blue-500 cursor-pointer relative bg-slate-900 group">
                   {char.imageBase64 ? (
                     <img src={char.imageBase64} alt="Char" className="w-full h-full object-cover" />
                   ) : (
                     <div className="absolute inset-0 flex flex-col items-center justify-center text-slate-600">
                        <svg className="w-6 h-6 mb-1" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"></path></svg>
                        <span className="text-[10px]">Upload</span>
                     </div>
                   )}
                   <input 
                      type="file" 
                      accept="image/*" 
                      className="hidden" 
                      onChange={(e) => handleImageUpload(char.id, e)}
                   />
                   <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center text-xs text-white transition-opacity">
                      Change
                   </div>
                </label>
                
                {/* AI Create Button */}
                <button 
                   onClick={() => openCharGenModal(char.id)}
                   className="w-full py-2 bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-500 hover:to-pink-500 text-white text-[10px] font-bold rounded shadow-lg shadow-purple-500/20 flex items-center justify-center gap-1 transition-transform transform hover:scale-105"
                >
                   <span>✨ Tạo nhân vật AI</span>
                </button>

                {char.imageBase64 && (
                  <button 
                    onClick={() => handleAnalyzeCharacter(char.id, char.imageBase64!)}
                    disabled={analyzingCharIds.has(char.id)}
                    className="w-full text-[10px] font-bold bg-blue-600 hover:bg-blue-500 text-white py-2 px-2 rounded flex items-center justify-center gap-1"
                  >
                    {analyzingCharIds.has(char.id) ? (
                      <>
                        <div className="w-2 h-2 bg-white rounded-full animate-ping"></div>
                        Wait..
                      </>
                    ) : (
                      <>
                        <span>🔍 Auto Describe</span>
                      </>
                    )}
                  </button>
                )}
              </div>

              {/* Inputs */}
              <div className="flex-grow grid grid-cols-1 gap-3">
                 <input
                    type="text"
                    placeholder="Character Name"
                    value={char.name}
                    onChange={(e) => handleCharacterChange(char.id, 'name', e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded px-3 py-2 text-sm text-white focus:ring-1 focus:ring-blue-500"
                 />
                 <div className="relative">
                    <textarea
                        placeholder="Description: Occupation, Personality, Appearance..."
                        value={char.description}
                        onChange={(e) => handleCharacterChange(char.id, 'description', e.target.value)}
                        className="w-full bg-slate-900 border border-slate-700 rounded px-3 py-2 text-sm text-white focus:ring-1 focus:ring-blue-500 resize-none h-24 custom-scrollbar"
                    />
                    {analyzingCharIds.has(char.id) && (
                        <div className="absolute inset-0 bg-slate-900/80 flex items-center justify-center rounded border border-blue-500/50">
                            <span className="text-xs text-blue-400 animate-pulse">Analyzing image with Gemini 3 Pro...</span>
                        </div>
                    )}
                 </div>
              </div>
            </div>
          ))}

          {inputs.characters.length < 13 && (
            <button
              onClick={handleAddCharacter}
              className="w-full py-3 border-2 border-dashed border-slate-800 rounded-lg text-slate-500 hover:text-blue-400 hover:border-blue-500/50 transition-colors flex items-center justify-center gap-2"
            >
               <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v16m8-8H4"></path></svg>
               <span>Add Reference Character</span>
            </button>
          )}
        </div>
      </div>

      <div className="mt-8">
        <button
          onClick={onSubmit}
          disabled={isLoading || !inputs.prompt}
          className={`w-full py-4 px-6 rounded-lg font-bold text-lg shadow-lg transition-all duration-300 flex items-center justify-center space-x-2 relative overflow-hidden
            ${isLoading || !inputs.prompt
              ? 'bg-slate-800 text-slate-500 cursor-not-allowed' 
              : 'bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-500 hover:to-purple-500 text-white shadow-blue-500/20 hover:shadow-blue-500/40'
            }`}
        >
          {isLoading ? (
            <>
              <svg className="animate-spin h-5 w-5 text-white z-10" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
              </svg>
              <span className="z-10 relative">
                  Generating Script... 
                  {scriptProgress ? ` (Page ${scriptProgress.current}/${scriptProgress.total})` : ''}
              </span>
              {/* Progress Bar Background */}
               {scriptProgress && (
                <div 
                    className="absolute bottom-0 left-0 top-0 bg-purple-900/50 transition-all duration-300 ease-linear border-r border-purple-400/30" 
                    style={{ width: `${Math.min(100, (scriptProgress.current / scriptProgress.total) * 100)}%` }}
                ></div>
             )}
            </>
          ) : (
            <>
              <span>Generate Script</span>
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 10V3L4 14h7v7l9-11h-7z" />
              </svg>
            </>
          )}
        </button>
      </div>

      {/* --- CHARACTER GENERATOR MODAL --- */}
      {isCharGenModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-fade-in">
           <div className="bg-slate-900 border border-slate-700 w-full max-w-5xl rounded-2xl shadow-2xl flex flex-col md:flex-row overflow-hidden max-h-[90vh]">
              
              {/* Left Column: Inputs */}
              <div className="w-full md:w-1/3 p-6 border-r border-slate-800 flex flex-col gap-4 overflow-y-auto custom-scrollbar bg-slate-900/50">
                  <h3 className="text-xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-purple-400 to-pink-400">
                      Tạo Nhân Vật AI
                  </h3>
                  
                  {/* Step 1 */}
                  <div className="space-y-2">
                      <div className="flex items-center gap-2">
                          <span className="bg-purple-600 text-white text-xs font-bold px-2 py-1 rounded">BƯỚC 1</span>
                          <label className="text-sm font-bold text-slate-300">Mô tả Nhân vật</label>
                      </div>
                      <p className="text-xs text-slate-500">Hãy mô tả ngoại hình, trang phục, vũ khí và cảm xúc.</p>
                      <textarea 
                         className="w-full h-32 bg-slate-950 border border-slate-700 rounded-lg p-3 text-sm text-white focus:ring-1 focus:ring-purple-500 resize-none"
                         placeholder="Ví dụ: Phụ kiện đặc trưng: Thường cầm theo một cuốn sách cổ, một chiếc quạt lụa tròn..."
                         value={charGenPrompt}
                         onChange={(e) => setCharGenPrompt(e.target.value)}
                      />
                  </div>

                  {/* Step 2 */}
                  <div className="space-y-2">
                      <div className="flex items-center gap-2">
                          <span className="bg-purple-600 text-white text-xs font-bold px-2 py-1 rounded">BƯỚC 2</span>
                          <label className="text-sm font-bold text-slate-300">Phong Cách Truyện</label>
                      </div>
                      <select
                        value={charGenStyle}
                        onChange={(e) => setCharGenStyle(e.target.value)}
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg p-3 text-sm text-white focus:ring-1 focus:ring-purple-500"
                      >
                        {CHARACTER_GEN_STYLES.map(style => (
                          <option key={style.id} value={style.label}>
                             {style.label}
                          </option>
                        ))}
                      </select>
                  </div>

                  <button 
                      onClick={handleGenerateCharacter}
                      disabled={isGeneratingChar || !charGenPrompt}
                      className={`mt-4 py-3 rounded-lg font-bold text-white shadow-lg transition-all flex items-center justify-center gap-2
                         ${isGeneratingChar || !charGenPrompt ? 'bg-slate-800 text-slate-500 cursor-not-allowed' : 'bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-500 hover:to-pink-500 shadow-purple-500/25'}
                      `}
                  >
                      {isGeneratingChar ? (
                          <>
                            <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                            Generating...
                          </>
                      ) : (
                          <>
                            <span>✨ Tạo Ngay</span>
                          </>
                      )}
                  </button>
                  
                  <button 
                      onClick={() => setIsCharGenModalOpen(false)}
                      className="text-xs text-slate-500 hover:text-white underline text-center"
                  >
                      Đóng / Hủy bỏ
                  </button>
              </div>

              {/* Right Column: Result */}
              <div className="w-full md:w-2/3 bg-black p-8 flex flex-col relative">
                  <h3 className="text-lg font-bold text-slate-400 mb-4">Kết quả</h3>
                  
                  <div className="flex-grow flex items-center justify-center border border-slate-800 rounded-xl bg-slate-900/50 relative overflow-hidden group">
                      {charGenImage ? (
                          <img src={charGenImage} alt="Generated Character" className="max-w-full max-h-[60vh] object-contain shadow-2xl" />
                      ) : (
                          <div className="text-center p-8">
                             {isGeneratingChar ? (
                                 <div className="flex flex-col items-center">
                                     <div className="w-16 h-16 border-4 border-purple-500/30 border-t-purple-500 rounded-full animate-spin mb-4"></div>
                                     <p className="text-purple-400 animate-pulse">Đang vẽ nhân vật của bạn...</p>
                                 </div>
                             ) : (
                                 <div className="flex flex-col items-center text-slate-600">
                                     <svg className="w-16 h-16 mb-4 opacity-20" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"></path></svg>
                                     <p>Nhập mô tả và nhấn "Tạo Ngay"</p>
                                 </div>
                             )}
                          </div>
                      )}
                  </div>

                  {/* History / Footer Actions */}
                  <div className="h-20 mt-6 border-t border-slate-800 pt-4 flex items-center justify-between">
                      <div className="flex flex-col">
                          <span className="text-sm font-bold text-slate-300">Lịch sử tạo hình</span>
                          <span className="text-xs text-slate-600">Chưa có lịch sử</span>
                      </div>

                      {charGenImage && (
                          <button 
                             onClick={handleAcceptCharacter}
                             className="px-6 py-3 bg-green-600 hover:bg-green-500 text-white font-bold rounded-lg shadow-lg shadow-green-600/20 flex items-center gap-2"
                          >
                              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7"></path></svg>
                              Đồng ý & Sử dụng
                          </button>
                      )}
                  </div>
              </div>

           </div>
        </div>
      )}
    </div>
  );
};