import React, { useState, useRef, useEffect } from 'react';
import { ComicInputs, ComicColorType, GeneratedPage, DialogueDensity, PageNumberPosition, CoverPageType } from './types';
import { generateComicScript, continueComicScript, regeneratePageScript, generatePageImage, setGeminiApiKey, clearMasterVisualContext } from './services/geminiService';
import { InputForm } from './components/InputForm';
import { ComicPanel } from './components/ComicPanel';
import { STORY_TYPES, COMIC_FONTS } from './constants';
import JSZip from 'jszip';
import { jsPDF } from 'jspdf';

const App: React.FC = () => {
  // --- API Key State ---
  const [hasApiKey, setHasApiKey] = useState(false);
  const [inputApiKey, setInputApiKey] = useState('');
  const [apiKeyError, setApiKeyError] = useState<string | null>(null);
  const [showKeyModal, setShowKeyModal] = useState(false);
  const [showGuideModal, setShowGuideModal] = useState(false);

  // --- App State ---
  const [inputs, setInputs] = useState<ComicInputs>({
    prompt: '',
    storyType: STORY_TYPES[0],
    pageCount: 5,
    coverPageType: CoverPageType.START,
    language: 'Vietnamese',
    colorType: ComicColorType.COLOR,
    style: 'Oda Eiichiro (One Piece)',
    font: COMIC_FONTS[4], // Default font
    battleEffects: 'None',
    aspectRatio: '9:16',
    imageSize: '1K',
    dialogueDensity: DialogueDensity.LOW,
    pageNumberPosition: PageNumberPosition.NONE,
    characters: [],
    existingVisualContext: '', // Initialize new field
    showScriptContent: true // Default to Yes
  });

  const [pages, setPages] = useState<GeneratedPage[]>([]);
  const [isLoadingScript, setIsLoadingScript] = useState(false);
  const [scriptProgress, setScriptProgress] = useState<{current: number, total: number} | null>(null);

  const [isContinuing, setIsContinuing] = useState(false);
  const [isGeneratingAll, setIsGeneratingAll] = useState(false);
  const [generationProgress, setGenerationProgress] = useState<{current: number, total: number} | null>(null);

  const [scriptError, setScriptError] = useState<string | null>(null);
  const [copiedPageId, setCopiedPageId] = useState<string | null>(null);
  
  // Lightbox State
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  
  // Donation Modal State
  const [showDonationModal, setShowDonationModal] = useState(false);

  // Edit Script State (Temp content holder while editing)
  const [editingContent, setEditingContent] = useState<string>("");

  const resultsRef = useRef<HTMLDivElement>(null);

  // --- API Key Management ---
  useEffect(() => {
    // Check local storage for cached key
    const cachedKey = localStorage.getItem('gemini_api_key');
    if (cachedKey) {
      setGeminiApiKey(cachedKey);
      setHasApiKey(true);
    } else {
      // Check environment var
      try {
        // @ts-ignore
        if (process.env.API_KEY) {
             setHasApiKey(true);
        }
      } catch(e) {}
    }
  }, []);

  const handleSaveKey = () => {
    if (!inputApiKey.trim()) {
      setApiKeyError("Please enter a valid API Key.");
      return;
    }
    
    setGeminiApiKey(inputApiKey.trim());
    setHasApiKey(true);
    setApiKeyError(null);
    setShowKeyModal(false);
  };

  const openKeyModal = () => {
     setShowKeyModal(true);
     setApiKeyError(null);
     setInputApiKey('');
  };

  // --- Handlers ---
  
  const handleCreateScript = async () => {
    setIsLoadingScript(true);
    setIsContinuing(false);
    setScriptError(null);
    setPages([]); 
    setCopiedPageId(null);
    setScriptProgress({ current: 0, total: inputs.pageCount });
    
    // Clear old master context when starting fresh
    clearMasterVisualContext();

    try {
      // 1. Generate the text script (list of pages)
      const pagesData = await generateComicScript(inputs, (count) => {
        setScriptProgress({ current: count, total: inputs.pageCount });
      });
      
      // 2. Transform into state objects
      const newPages: GeneratedPage[] = pagesData.map((page) => ({
        pageNumber: page.pageNumber,
        content: page.content,
        id: Math.random().toString(36).substring(7),
        isGenerating: false,
        isRegeneratingScript: false,
        isEditingScript: false,
        isScriptExpanded: inputs.showScriptContent // Initialize based on user preference
      }));

      setPages(newPages);
      
      // Scroll to results
      setTimeout(() => {
        resultsRef.current?.scrollIntoView({ behavior: 'smooth' });
      }, 100);

    } catch (error: any) {
      console.error(error);
      const errorMsg = error?.message || JSON.stringify(error);
      setScriptError("Failed to create script. Please try again. " + errorMsg);
    } finally {
      setIsLoadingScript(false);
      setScriptProgress(null);
    }
  };

  const handleContinueScript = async () => {
    if (pages.length === 0) return;
    
    setIsContinuing(true);
    setScriptError(null);
    
    const lastPage = pages[pages.length - 1];
    
    // Fix: Calculate total expected pages based on Page Numbers logic, not just count.
    const targetEndPageNum = (() => {
        if (inputs.coverPageType === CoverPageType.END || inputs.coverPageType === CoverPageType.BOTH) {
            return inputs.pageCount + 1;
        }
        return inputs.pageCount;
    })();

    // Initialize progress tracking for continuation
    // We start from the last known page number.
    setScriptProgress({ current: lastPage.pageNumber, total: targetEndPageNum });

    try {
      const newPagesData = await continueComicScript(lastPage, inputs, (count) => {
        // Count is the number of *new* pages generated in this batch.
        // So current progress is previous total + new count.
        setScriptProgress({ current: lastPage.pageNumber + count, total: targetEndPageNum });
      });
      
      if (newPagesData.length === 0) {
         setScriptError("AI decided the story is finished or could not generate more pages. Try increasing page count target.");
         setIsContinuing(false);
         setScriptProgress(null);
         return;
      }

      const newPages: GeneratedPage[] = newPagesData.map((page) => ({
        pageNumber: page.pageNumber,
        content: page.content,
        id: Math.random().toString(36).substring(7),
        isGenerating: false,
        isRegeneratingScript: false,
        isEditingScript: false,
        isScriptExpanded: inputs.showScriptContent
      }));
      
      setPages(prev => [...prev, ...newPages]);
      
      // Scroll to the new content
      setTimeout(() => {
         window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
      }, 100);

    } catch (error: any) {
      console.error("Continue Error:", error);
      setScriptError("Failed to continue script. Please try again.");
    } finally {
      setIsContinuing(false);
      setScriptProgress(null);
    }
  };

  const handleUpdatePage = (id: string, updates: Partial<GeneratedPage>) => {
    setPages(prevPages => prevPages.map(p => p.id === id ? { ...p, ...updates } : p));
  };

  const handleToggleScript = (id: string) => {
    const page = pages.find(p => p.id === id);
    if (page) {
        handleUpdatePage(id, { isScriptExpanded: !page.isScriptExpanded });
    }
  };

  const handleGenerateAllImages = async () => {
    if (isGeneratingAll) return;
    setIsGeneratingAll(true);
    setScriptError(null);
    
    // Create a copy of pages to iterate over to avoid dependency issues
    // We only generate for pages that don't have an image yet.
    const pagesToGenerate = pages.filter(p => !p.imageUrl);
    setGenerationProgress({ current: 0, total: pagesToGenerate.length });

    let criticalErrorOccurred = false;
    let completedCount = 0;

    for (const page of pagesToGenerate) {
       if (criticalErrorOccurred) break;
       
       // Update UI to show which one we are working on (1-based index)
       setGenerationProgress({ current: completedCount + 1, total: pagesToGenerate.length });

       handleUpdatePage(page.id, { isGenerating: true, imageError: undefined });
       try {
          const imageUrl = await generatePageImage(page, inputs);
          handleUpdatePage(page.id, { imageUrl, isGenerating: false });
       } catch (error: any) {
          console.error(`Error generating page ${page.pageNumber}:`, error);
          const errorMsg = error?.message || JSON.stringify(error);
          
          // We allow fallback in generatePageImage, so if it throws here, it really failed.
          if (errorMsg.includes("403") || errorMsg.includes("PERMISSION_DENIED")) {
             setScriptError("Image Generation Failed (403). Both 'Pro' and 'Flash' models failed. Please check your API Key permissions.");
             handleUpdatePage(page.id, { isGenerating: false, imageError: "Generation Failed" });
             criticalErrorOccurred = true;
          } else {
             handleUpdatePage(page.id, { isGenerating: false, imageError: "Generation Failed" });
          }
       }
       completedCount++;
    }
    setIsGeneratingAll(false);
    setGenerationProgress(null);
  };

  const handleRegenerateSingleScript = async (pageId: string) => {
    const page = pages.find(p => p.id === pageId);
    if (!page) return;

    handleUpdatePage(pageId, { isRegeneratingScript: true });
    try {
      const newContent = await regeneratePageScript(page.pageNumber, page.content, inputs, inputs.dialogueDensity);
      handleUpdatePage(pageId, { content: newContent, isRegeneratingScript: false });
    } catch (e) {
      console.error(e);
      handleUpdatePage(pageId, { isRegeneratingScript: false });
    }
  };

  // --- Edit Script Handlers ---
  const handleStartEdit = (page: GeneratedPage) => {
    setEditingContent(page.content);
    handleUpdatePage(page.id, { isEditingScript: true });
  };

  const handleSaveEdit = (pageId: string) => {
    handleUpdatePage(pageId, { content: editingContent, isEditingScript: false });
    setEditingContent("");
  };

  const handleCancelEdit = (pageId: string) => {
    handleUpdatePage(pageId, { isEditingScript: false });
    setEditingContent("");
  };

  const handleDownloadZip = async () => {
    const imagesToZip = pages.filter(p => p.imageUrl);
    if (imagesToZip.length === 0) return;

    const zip = new JSZip();
    
    imagesToZip.forEach(page => {
      if (page.imageUrl) {
        const base64Data = page.imageUrl.split(',')[1];
        const fileName = page.pageNumber === 0 ? "FrontCover.png" : (page.pageNumber > inputs.pageCount ? "BackCover.png" : `Page_${page.pageNumber}.png`);
        zip.file(fileName, base64Data, { base64: true });
      }
    });

    try {
      const content = await zip.generateAsync({ type: "blob" });
      const url = window.URL.createObjectURL(content);
      const link = document.createElement('a');
      link.href = url;
      link.download = `ComicAI_Images_${Date.now()}.zip`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
    } catch (error) {
      console.error("Failed to zip images", error);
    }
  };

  const handleDownloadScriptsZip = async () => {
    if (pages.length === 0) return;

    const zip = new JSZip();
    let fullScript = "";

    // Sort to ensure order in total script
    const sortedPages = [...pages].sort((a, b) => a.pageNumber - b.pageNumber);

    sortedPages.forEach(page => {
      // 1. Individual Page File
      const fileName = `Page_${page.pageNumber}.txt`;
      zip.file(fileName, page.content);

      // 2. Append to Total Script
      fullScript += `--------------------------------------------------\n`;
      fullScript += `PAGE ${page.pageNumber}\n`;
      fullScript += `--------------------------------------------------\n`;
      fullScript += `${page.content}\n\n`;
    });

    // 3. Add Total Script File
    zip.file("totalScripts.txt", fullScript);

    try {
      const content = await zip.generateAsync({ type: "blob" });
      const url = window.URL.createObjectURL(content);
      const link = document.createElement('a');
      link.href = url;
      link.download = `ComicAI_Scripts_${Date.now()}.zip`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
    } catch (error) {
      console.error("Failed to zip scripts", error);
    }
  };

  const handleDownloadPDF = async () => {
    const imagesToPdf = pages.filter(p => p.imageUrl);
    if (imagesToPdf.length === 0) return;

    const doc = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4'
    });

    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();

    for (let i = 0; i < imagesToPdf.length; i++) {
        const page = imagesToPdf[i];
        if (i > 0) {
            doc.addPage();
        }

        if (page.imageUrl) {
            // Create an image element to get natural dimensions
            const img = new Image();
            img.src = page.imageUrl;
            await new Promise((resolve) => { img.onload = resolve; });

            const imgWidth = img.width;
            const imgHeight = img.height;
            
            // Calculate scale to fit page while maintaining aspect ratio
            const widthRatio = pageWidth / imgWidth;
            const heightRatio = pageHeight / imgHeight;
            const scale = Math.min(widthRatio, heightRatio);

            const finalWidth = imgWidth * scale;
            const finalHeight = imgHeight * scale;

            // Center image
            const x = (pageWidth - finalWidth) / 2;
            const y = (pageHeight - finalHeight) / 2;

            doc.addImage(page.imageUrl, 'PNG', x, y, finalWidth, finalHeight);
        }
    }

    doc.save(`ComicAI_${Date.now()}.pdf`);
  };

  const handleContribute = () => {
    window.open('https://drive.google.com/drive/folders/1I5tU-ZrXgHhFKg00nsAG1xqttZ9o8xjs', '_blank');
  };

  const handleCopyScript = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedPageId(id);
      setTimeout(() => setCopiedPageId(null), 2000);
    } catch (err) {
      console.error('Failed to copy text: ', err);
    }
  };

  // --- Calculations ---
  // Fix: Calculate total expected pages based on Page Numbers logic, not just count.
  const targetEndPageNum = (() => {
    if (inputs.coverPageType === CoverPageType.END || inputs.coverPageType === CoverPageType.BOTH) {
        return inputs.pageCount + 1;
    }
    return inputs.pageCount;
  })();

  const lastPageNum = pages.length > 0 ? pages[pages.length - 1].pageNumber : -1;
  
  // It is incomplete if we haven't reached the target end page number.
  // We strictly check the number, not the array length, to avoid issues if a page was skipped or misnumbered.
  const isScriptIncomplete = pages.length > 0 && lastPageNum < targetEndPageNum;

  // Progress for visual bar
  const progressPercentage = Math.min(100, (lastPageNum / targetEndPageNum) * 100);

  // --- Render ---

  if (!hasApiKey) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-4 font-sans">
         {/* Auth UI */}
        <div className="bg-slate-900 p-10 rounded-3xl border border-slate-800 shadow-2xl max-w-lg w-full text-center relative overflow-hidden">
          <div className="absolute top-0 left-0 w-full h-2 bg-gradient-to-r from-blue-600 via-purple-600 to-pink-600"></div>
          <div className="absolute -top-24 -left-24 w-48 h-48 bg-blue-600/20 rounded-full blur-3xl"></div>
          <div className="absolute -bottom-24 -right-24 w-48 h-48 bg-purple-600/20 rounded-full blur-3xl"></div>

          <div className="relative z-10">
            <div className="w-20 h-20 bg-gradient-to-br from-blue-600 to-purple-600 rounded-2xl flex items-center justify-center mx-auto mb-8 shadow-xl shadow-purple-500/30 transform rotate-3">
              <span className="font-extrabold text-white text-4xl">C</span>
            </div>
            
            <h1 className="text-3xl font-bold text-white mb-4 tracking-tight">AIComicFlow Studio</h1>
            <p className="text-slate-400 mb-8 text-lg leading-relaxed">
              Enter <span className="text-blue-400 font-semibold">Gemini Studio</span>
            </p>
            
            <div className="space-y-4 text-left">
               <button 
                 onClick={() => setHasApiKey(true)}
                 className="w-full py-4 px-6 bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-500 hover:to-purple-500 text-white font-bold text-lg rounded-xl transition-all transform hover:scale-[1.02] shadow-xl shadow-blue-600/20 flex items-center justify-center space-x-2"
               >
                 <span>Xác nhận: Đã nhập Key (góc phải trên cùng icon 🔑 )</span>
               </button>
               
               <p className="text-center text-sm text-green-400 font-medium bg-green-900/20 py-2 rounded-lg border border-green-900/50">
                 Api hoạt động tốt trên GGStudio-Billing
               </p>
            </div>

            <div className="mt-8 pt-6 border-t border-slate-800/50">
               <p className="text-[10px] text-slate-600 mt-2">Note: 'Pro' models for Image Generation may require a paid project.</p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 selection:bg-blue-500 selection:text-white font-sans">
      
      {/* Header */}
      <header className="border-b border-slate-800 bg-slate-900/50 backdrop-blur-md sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 py-4 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="bg-gradient-to-br from-blue-600 to-purple-600 w-8 h-8 rounded-lg flex items-center justify-center shadow-lg shadow-purple-500/20">
              <span className="font-bold text-white">C</span>
            </div>
            <h1 className="text-xl font-bold tracking-tight text-slate-100">AIComicFlow Studio</h1>
          </div>
          <div className="flex items-center gap-3">
             <button
                onClick={handleContribute}
                className="hidden sm:flex items-center gap-2 px-3 py-1.5 bg-green-600/20 hover:bg-green-600/40 text-green-400 text-xs font-bold rounded-lg border border-green-600/50 transition-all"
                title="Xem - Đóng góp file PDF bạn ở đây"
             >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"></path></svg>
                <span>Xem - Đóng góp PDF</span>
             </button>
             
             {/* Key Hint/Button Area */}
             <div className="hidden sm:block text-xs font-medium text-slate-500 px-3 py-1 bg-slate-900 rounded-full border border-slate-800 cursor-pointer hover:text-slate-300 hover:border-slate-700 transition-colors">
                Nhấn vào biểu tượng khoá trên góc phải màn hình 🔑 để nhập Key Billing
             </div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-10">
        
        <div className="mb-12 text-center">
          <h2 className="text-4xl sm:text-5xl font-extrabold mb-6 bg-clip-text text-transparent bg-gradient-to-r from-blue-400 via-purple-400 to-pink-400 tracking-tight">
            AIComicFlow GENv1.2
          </h2>
          <p className="text-slate-400 text-lg max-w-xl mx-auto">
            Generate comprehensive comic scripts and visualize them page-by-page using advanced AI.
          </p>
        </div>

        {/* Input Section */}
        <div className="max-w-3xl mx-auto mb-8">
          <InputForm 
            inputs={inputs} 
            setInputs={setInputs} 
            onSubmit={handleCreateScript}
            isLoading={isLoadingScript}
            scriptProgress={scriptProgress}
          />
        </div>

        {/* Error Message */}
        {scriptError && (
          <div className="max-w-3xl mx-auto p-4 bg-red-900/20 border border-red-800/50 rounded-lg text-red-200 text-center mb-8 animate-fade-in">
            <div className="flex items-center justify-center gap-2 font-bold mb-1">
               <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>
               <span>Attention Needed</span>
            </div>
            <p>{scriptError}</p>
            {scriptError.includes("API Key is missing") && (
                <button 
                    onClick={openKeyModal}
                    className="mt-2 text-sm bg-red-800 hover:bg-red-700 text-white px-3 py-1 rounded"
                >
                    Enter API Key
                </button>
            )}
          </div>
        )}

        {/* Generate All Images Button - Only visible when script exists */}
        {pages.length > 0 && !isScriptIncomplete && (
           <div className="max-w-3xl mx-auto mb-12 animate-fade-in">
              <button
                 onClick={handleGenerateAllImages}
                 disabled={isGeneratingAll || pages.every(p => !!p.imageUrl)}
                 className={`
                    w-full py-4 px-6 rounded-xl font-bold text-lg shadow-lg border border-slate-700/50 transition-all duration-300 flex items-center justify-center space-x-3 relative overflow-hidden
                    ${isGeneratingAll || pages.every(p => !!p.imageUrl)
                       ? 'bg-slate-900 text-slate-600 cursor-not-allowed' 
                       : 'bg-slate-800 hover:bg-slate-700 text-blue-400 hover:text-blue-300 hover:shadow-blue-900/20'
                    }
                 `}
              >
                 {isGeneratingAll ? (
                   <>
                     <svg className="animate-spin h-5 w-5 text-blue-500 z-10" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                       <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                       <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                     </svg>
                     <span className="z-10 relative">
                         Generating Images... 
                         {generationProgress ? ` (Pic ${generationProgress.current}/${generationProgress.total})` : ''}
                     </span>
                     
                     {/* Progress Bar Background */}
                     {generationProgress && (
                        <div 
                            className="absolute bottom-0 left-0 top-0 bg-blue-900/30 transition-all duration-300 ease-linear border-r border-blue-500/50" 
                            style={{ width: `${(generationProgress.current / generationProgress.total) * 100}%` }}
                        ></div>
                     )}
                   </>
                 ) : (
                   <>
                     <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"></path></svg>
                     <span>Generate All Missing Images</span>
                   </>
                 )}
              </button>
           </div>
        )}

        {/* Global Actions (Download All) */}
        {pages.some(p => p.imageUrl) || pages.length > 0 ? (
          <div className="max-w-7xl mx-auto mb-8 flex flex-wrap justify-end gap-3 animate-fade-in">
             
             {/* Download Scripts */}
             <button
               onClick={handleDownloadScriptsZip}
               className="flex items-center space-x-2 bg-slate-800 hover:bg-slate-700 text-purple-300 px-5 py-2 rounded-full font-medium shadow-lg border border-slate-700 transition-all"
             >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"></path></svg>
                <span>Download Scripts (TXT/ZIP)</span>
             </button>

             {pages.some(p => p.imageUrl) && (
             <button 
               onClick={handleDownloadZip}
               className="flex items-center space-x-2 bg-slate-800 hover:bg-slate-700 text-blue-300 px-5 py-2 rounded-full font-medium shadow-lg border border-slate-700 transition-all"
             >
               <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                 <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
               </svg>
               <span>Download Images (ZIP)</span>
             </button>
             )}

             {pages.some(p => p.imageUrl) && (
             <button 
               onClick={handleDownloadPDF}
               className="flex items-center space-x-2 bg-red-900/80 hover:bg-red-800 text-white px-5 py-2 rounded-full font-medium shadow-lg border border-red-700 transition-all"
             >
               <svg className="w-5 h-5 text-red-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
               </svg>
               <span>Download PDF</span>
             </button>
             )}

             {/* Contribute Button */}
             <button 
               onClick={handleContribute}
               className="flex items-center space-x-2 bg-green-700 hover:bg-green-600 text-white px-5 py-2 rounded-full font-medium shadow-lg border border-green-600 transition-all"
               title="Open Community Folder"
             >
                <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"></path></svg>
                <span>Đóng góp file PDF bạn ở đây</span>
             </button>
          </div>
        ) : null}

        {/* Results Section */}
        <div ref={resultsRef} className="space-y-24 pb-20">
          {pages.map((page) => {
            let pageTitle = `Script Page ${page.pageNumber}`;
            if (page.pageNumber === 0) pageTitle = "Script Front Cover";
            else if (page.pageNumber > inputs.pageCount) pageTitle = "Script Back Cover";
            
            // Default to expanded if undefined
            const isScriptExpanded = page.isScriptExpanded ?? true;

            return (
            <div key={page.id} className="animate-fade-in">
              
              <div className="flex items-center mb-6">
                <div className="h-px bg-slate-800 flex-grow"></div>
                <span className="mx-4 px-4 py-1 bg-slate-900 border border-slate-800 rounded-full text-slate-400 text-sm font-mono uppercase tracking-widest">
                  {pageTitle}
                </span>
                <div className="h-px bg-slate-800 flex-grow"></div>
              </div>

              <div className={`flex flex-col lg:flex-row gap-8 ${isScriptExpanded ? 'lg:h-[800px]' : ''}`}>
                
                {/* Left Column: The Full Script View */}
                <div className={`lg:w-1/2 bg-slate-900/30 border border-slate-800 rounded-2xl overflow-hidden flex flex-col transition-all duration-300 ${isScriptExpanded ? '' : 'h-fit'}`}>
                  {/* Script Controls Toolbar */}
                  <div className="p-3 border-b border-slate-800 bg-slate-900/80 backdrop-blur flex flex-wrap items-center justify-between gap-2">
                     <div className="flex items-center gap-2">
                        <button 
                          onClick={() => handleToggleScript(page.id)}
                          className="text-slate-400 hover:text-white transition-colors"
                          title={isScriptExpanded ? "Collapse Script" : "Expand Script"}
                        >
                           <svg className={`w-4 h-4 transform transition-transform ${isScriptExpanded ? 'rotate-0' : '-rotate-90'}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                             <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7"></path>
                           </svg>
                        </button>
                        <h3 className="text-sm font-bold text-slate-400 uppercase tracking-wide cursor-pointer" onClick={() => handleToggleScript(page.id)}>
                           Script Content
                        </h3>
                     </div>
                     
                     {isScriptExpanded && (
                     <div className="flex items-center gap-2">
                        
                        {/* Actions */}
                        {!page.isEditingScript ? (
                          <>
                            <button 
                               onClick={() => handleStartEdit(page)}
                               className="bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium px-3 py-1 rounded border border-slate-700 transition-colors flex items-center gap-1"
                            >
                               <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"></path></svg>
                               <span>Edit</span>
                            </button>

                            <button 
                              onClick={() => handleRegenerateSingleScript(page.id)}
                              disabled={page.isRegeneratingScript}
                              className="bg-blue-600/20 hover:bg-blue-600/40 text-blue-400 text-xs font-medium px-3 py-1 rounded border border-blue-600/50 transition-colors"
                            >
                              {page.isRegeneratingScript ? 'Rewriting...' : 'AI Rewrite'}
                            </button>

                            <button
                              onClick={() => handleCopyScript(page.id, page.content)}
                              className="bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium px-3 py-1 rounded border border-slate-700 transition-colors flex items-center gap-1"
                            >
                              {copiedPageId === page.id ? (
                                <>
                                  <svg className="w-3 h-3 text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7"></path></svg>
                                  <span className="text-green-400">Copied</span>
                                </>
                              ) : (
                                <>
                                  <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2v-1M8 5a2 2 0 002 2h2a2 2 0 002-2M8 5a2 2 0 012-2h2a2 2 0 012 2m0 0h2a2 2 0 012 2v3m2 4H10m0 0l3-3m-3 3l3 3"></path></svg>
                                  <span>Copy</span>
                                </>
                              )}
                            </button>
                          </>
                        ) : (
                          <>
                            <button 
                               onClick={() => handleSaveEdit(page.id)}
                               className="bg-green-600 hover:bg-green-500 text-white text-xs font-medium px-3 py-1 rounded border border-green-500 transition-colors"
                            >
                               Save
                            </button>
                            <button 
                               onClick={() => handleCancelEdit(page.id)}
                               className="bg-slate-700 hover:bg-slate-600 text-white text-xs font-medium px-3 py-1 rounded border border-slate-600 transition-colors"
                            >
                               Cancel
                            </button>
                          </>
                        )}
                     </div>
                     )}
                  </div>

                  {isScriptExpanded && (
                  <div className="flex-grow p-8 overflow-y-auto custom-scrollbar relative animate-fade-in">
                     {page.isRegeneratingScript && (
                        <div className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center z-10">
                           <div className="animate-spin w-8 h-8 border-2 border-blue-500 border-t-transparent rounded-full"></div>
                        </div>
                     )}
                     
                     {page.isEditingScript ? (
                        <textarea
                          className="w-full h-full bg-slate-950/50 border border-slate-700 rounded p-4 text-slate-300 font-sans text-lg leading-relaxed focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none resize-none"
                          value={editingContent}
                          onChange={(e) => setEditingContent(e.target.value)}
                        />
                     ) : (
                       <div className="prose prose-invert prose-lg max-w-none">
                          <p className="whitespace-pre-wrap leading-relaxed text-slate-300 font-sans">
                            {page.content}
                          </p>
                       </div>
                     )}
                  </div>
                  )}
                </div>

                {/* Right Column: Visual Storyboard (Full Page) */}
                <div className={`lg:w-1/2 bg-slate-900/10 rounded-2xl ${isScriptExpanded ? '' : 'h-[500px] lg:h-[800px]'}`}>
                  <ComicPanel 
                    page={page} 
                    globalInputs={inputs}
                    onUpdatePage={handleUpdatePage}
                    onImageClick={setSelectedImage}
                  />
                </div>

              </div>
            </div>
          );
          })}

          {/* --- STICKY FOOTER FOR CONTINUATION --- */}
          {/* Show this whenever pages are present but incomplete (based on Page Number Logic) */}
          {pages.length > 0 && isScriptIncomplete && (
             <div className="fixed bottom-0 left-0 right-0 bg-slate-900/95 backdrop-blur border-t border-yellow-600/30 p-4 shadow-2xl z-40 animate-slide-up">
                <div className="max-w-4xl mx-auto flex flex-col md:flex-row items-center justify-between gap-4">
                   
                   <div className="flex-1 w-full">
                      <div className="flex items-center justify-between mb-2">
                         <span className="font-bold text-yellow-400 flex items-center gap-2">
                            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"></path></svg>
                            Incomplete Script
                         </span>
                         <span className="text-xs text-slate-400">Page {lastPageNum} / {targetEndPageNum} (Target)</span>
                      </div>
                      <div className="w-full bg-slate-800 rounded-full h-2 overflow-hidden">
                         <div className="h-full bg-yellow-500 striped-bg transition-all duration-500" style={{ width: `${progressPercentage}%` }}></div>
                      </div>
                   </div>

                   <button
                      onClick={handleContinueScript}
                      disabled={isContinuing}
                      className={`
                         w-full md:w-auto px-6 py-3 rounded-lg font-bold shadow-lg transition-all flex items-center justify-center gap-2 relative overflow-hidden
                         ${isContinuing 
                            ? 'bg-slate-800 text-slate-500 cursor-not-allowed' 
                            : 'bg-gradient-to-r from-yellow-600 to-orange-600 hover:from-yellow-500 hover:to-orange-500 text-white'
                         }
                      `}
                   >
                      {isContinuing ? (
                        <>
                           <div className="animate-spin w-4 h-4 border-2 border-white/50 border-t-white rounded-full z-10"></div>
                           <span className="z-10">
                               Generating... 
                               {scriptProgress && ` (${scriptProgress.current}/${scriptProgress.total})`}
                           </span>
                           {/* Progress Bar on Button */}
                            {scriptProgress && (
                                <div 
                                    className="absolute bottom-0 left-0 top-0 bg-orange-900/50 transition-all duration-300 ease-linear" 
                                    style={{ width: `${Math.min(100, (scriptProgress.current / scriptProgress.total) * 100)}%` }}
                                ></div>
                            )}
                        </>
                      ) : (
                        <>
                           <span>Continue Generating ({targetEndPageNum - lastPageNum} Pages Left)</span>
                           <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 5l7 7-7 7M5 5l7 7-7 7"></path></svg>
                        </>
                      )}
                   </button>
                </div>
             </div>
          )}

          {/* Completion Status (Static) */}
          {pages.length > 0 && !isScriptIncomplete && (
             <div className="mt-8 p-6 border border-green-600/30 bg-slate-900/50 rounded-xl text-center animate-fade-in">
                 <h3 className="text-xl font-bold text-green-400 mb-2 flex items-center justify-center gap-2">
                    <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>
                    Script Complete!
                 </h3>
                 <p className="text-slate-400">All pages (up to Page {targetEndPageNum}) have been generated.</p>
             </div>
          )}

        </div>
      </main>

      {/* Donation Button (Fixed Bottom Left) */}
      <button
        onClick={() => setShowDonationModal(true)}
        className="fixed bottom-6 left-6 z-50 bg-yellow-600 hover:bg-yellow-500 text-white font-bold py-3 px-4 rounded-full shadow-2xl border border-yellow-500 transition-all transform hover:scale-105 flex items-center gap-2"
      >
         <span className="text-xl">☕</span>
         <span className="hidden sm:inline text-sm">Đãi mình 1 CAFE</span>
      </button>

      {/* Donation Modal */}
      {showDonationModal && (
        <div className="fixed inset-0 z-[60] bg-black/80 flex items-center justify-center p-4 backdrop-blur-sm animate-fade-in" onClick={() => setShowDonationModal(false)}>
            <div className="bg-white text-slate-900 p-6 rounded-2xl shadow-2xl max-w-sm w-full relative border-4 border-yellow-500/30" onClick={e => e.stopPropagation()}>
                
                <button 
                    onClick={() => setShowDonationModal(false)}
                    className="absolute top-3 right-3 text-slate-400 hover:text-slate-600"
                >
                    <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12"></path></svg>
                </button>

                <div className="text-center mb-6">
                    <div className="w-16 h-16 bg-yellow-100 rounded-full flex items-center justify-center mx-auto mb-3">
                        <span className="text-3xl">☕</span>
                    </div>
                    <p className="text-sm text-slate-500 mt-1">Ủng hộ các ý tưởng hay - GGSTUDIO ❤️</p>
                    <p className="text-sm text-slate-500 mt-1">Cảm ơn các bạn ❤️❤️❤️</p>
                </div>

                {/* VietQR Generated Image */}
                <div className="bg-slate-100 p-2 rounded-xl mb-4 border border-slate-200">
                    <img
                        src="https://img.vietqr.io/image/STB-0961834401-compact.jpg?accountName=TRAN%20MINH%20CHIEN&addInfo=Ung%20Ho%20ComicAI"
                        alt="QR Chuyen khoan"
                        className="w-full rounded-lg mix-blend-multiply"
                    />
                </div>

                <div className="bg-slate-50 rounded-lg p-4 border border-slate-200 text-center space-y-2 mb-4">
                    <div>
                        <p className="text-xs text-slate-500 uppercase font-bold">Tên tài khoản</p>
                        <p className="font-bold text-lg text-slate-900">TRẦN MINH CHIẾN</p>
                    </div>
                    <div>
                        <p className="text-xs text-slate-500 uppercase font-bold">Số tài khoản</p>
                        <div className="flex items-center justify-center gap-2">
                            <p className="font-mono text-xl font-bold text-blue-700 tracking-wider">0961834401</p>
                            <button onClick={() => { navigator.clipboard.writeText("0961834401"); }} className="text-slate-400 hover:text-blue-600" title="Copy">
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2v-1M8 5a2 2 0 002 2h2a2 2 0 002-2M8 5a2 2 0 012-2h2a2 2 0 012 2m0 0h2a2 2 0 012 2v3m2 4H10m0 0l3-3m-3 3l3 3"></path></svg>
                            </button>
                        </div>
                    </div>
                    <div>
                        <p className="text-xs text-slate-500 uppercase font-bold">Ngân hàng</p>
                        <p className="font-semibold text-blue-600">SACOMBANK</p>
                    </div>
                </div>

                <button 
                    onClick={() => setShowDonationModal(false)} 
                    className="w-full bg-slate-900 hover:bg-slate-800 text-white py-3 rounded-xl font-bold transition-colors shadow-lg"
                >
                    Đóng
                </button>
            </div>
        </div>
      )}

      {/* Full Screen Image Lightbox */}
      {selectedImage && (
        <div 
          className="fixed inset-0 z-[100] bg-black/95 backdrop-blur-md flex items-center justify-center p-4 animate-fade-in"
          onClick={() => setSelectedImage(null)}
        >
          <button 
            className="absolute top-6 right-6 text-white/50 hover:text-white transition-colors"
            onClick={() => setSelectedImage(null)}
          >
             <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12"></path></svg>
          </button>
          <img 
            src={selectedImage} 
            alt="Full Screen" 
            className="max-w-full max-h-full object-contain shadow-2xl rounded-lg"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
      
      {/* API Key Modal (Force user to input key if missing) */}
      {showKeyModal && (
        <div className="fixed inset-0 z-[70] bg-black/80 flex items-center justify-center p-4 backdrop-blur-sm animate-fade-in">
           <div className="bg-slate-900 border border-slate-700 p-6 rounded-2xl shadow-2xl max-w-md w-full">
              <h3 className="text-xl font-bold text-white mb-4">Enter Gemini API Key</h3>
              <p className="text-sm text-slate-400 mb-4">
                 To use ComicAI Studio, you need a valid Google Gemini API Key.
                 <br/>
                 <a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noreferrer" className="text-blue-400 hover:underline">Get API Key here</a>
              </p>
              
              <input 
                 type="password" 
                 value={inputApiKey}
                 onChange={(e) => setInputApiKey(e.target.value)}
                 placeholder="AIzaSy..."
                 className="w-full bg-slate-950 border border-slate-800 rounded-lg p-3 text-white mb-2 focus:ring-2 focus:ring-blue-500"
              />
              {apiKeyError && <p className="text-red-400 text-xs mb-4">{apiKeyError}</p>}
              
              <div className="flex justify-end gap-3 mt-4">
                 <button 
                    onClick={() => setShowKeyModal(false)}
                    className="text-slate-400 hover:text-white text-sm px-3"
                 >
                    Cancel
                 </button>
                 <button 
                    onClick={handleSaveKey}
                    className="bg-blue-600 hover:bg-blue-500 text-white font-bold py-2 px-6 rounded-lg"
                 >
                    Save Key
                 </button>
              </div>
           </div>
        </div>
      )}

    </div>
  );
};

export default App;