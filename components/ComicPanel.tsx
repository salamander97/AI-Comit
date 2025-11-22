import React from 'react';
import { GeneratedPage, ComicInputs } from '../types';
import { generatePageImage } from '../services/geminiService';

interface ComicPanelProps {
  page: GeneratedPage;
  globalInputs: ComicInputs;
  onUpdatePage: (id: string, updates: Partial<GeneratedPage>) => void;
  onImageClick: (imageUrl: string) => void; // New prop
}

export const ComicPanel: React.FC<ComicPanelProps> = ({ page, globalInputs, onUpdatePage, onImageClick }) => {

  const handleGenerateImage = async () => {
    onUpdatePage(page.id, { isGenerating: true, imageError: undefined });
    try {
      const imageUrl = await generatePageImage(page, globalInputs);
      onUpdatePage(page.id, { imageUrl, isGenerating: false });
    } catch (err) {
      onUpdatePage(page.id, { isGenerating: false, imageError: "Failed to generate image." });
    }
  };

  const handleDownload = (e: React.MouseEvent) => {
    e.stopPropagation(); 
    if (!page.imageUrl) return;
    
    const link = document.createElement('a');
    link.href = page.imageUrl;
    link.download = `ComicAI_Page_${page.pageNumber}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="flex flex-col group relative h-full">
      {/* Image Container */}
      <div className={`
        relative w-full h-full min-h-[500px] rounded-xl overflow-hidden border bg-black transition-all duration-300
        ${page.imageUrl ? 'border-slate-700 shadow-2xl cursor-zoom-in' : 'border-slate-800 border-dashed hover:border-slate-600'}
      `}
      onClick={() => page.imageUrl && !page.isGenerating && onImageClick(page.imageUrl)}
      >
        
        {page.imageUrl ? (
          <img 
            src={page.imageUrl} 
            alt={`Page ${page.pageNumber}`} 
            className="w-full h-full object-contain bg-slate-900"
          />
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center">
             {page.isGenerating ? (
                <>
                  <div className="w-12 h-12 border-4 border-blue-500/30 border-t-blue-500 rounded-full animate-spin mb-4"></div>
                  <span className="text-sm text-blue-400 font-medium animate-pulse">Creating Masterpiece...</span>
                  <p className="text-xs text-slate-600 mt-2 max-w-xs">This may take a few seconds using Gemini 3 Image Preview</p>
                </>
             ) : (
                <div className="text-slate-700 group-hover:text-slate-500 transition-colors cursor-pointer" onClick={(e) => { e.stopPropagation(); handleGenerateImage(); }}>
                  <svg className="w-20 h-20 mx-auto mb-4 opacity-40" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                  </svg>
                  <p className="text-base font-semibold">Generate Visual Page</p>
                  <p className="text-xs mt-2 opacity-60">Click to generate storyboard</p>
                </div>
             )}
          </div>
        )}

        {/* Controls Overlay */}
        <div className={`
           absolute bottom-0 left-0 right-0 p-6 bg-gradient-to-t from-black via-black/90 to-transparent
           flex items-end justify-between
           ${page.imageUrl ? 'opacity-0 group-hover:opacity-100' : 'opacity-100'}
           transition-opacity duration-200
           pointer-events-none 
        `}>
           <div className="flex items-center gap-3 pointer-events-auto">
              <div className="text-white font-bold drop-shadow-md">
                 <span className="bg-slate-800/80 px-2 py-1 rounded text-xs uppercase tracking-wider">Page {page.pageNumber}</span>
              </div>
              
              {/* Download Button */}
              {page.imageUrl && !page.isGenerating && (
                <button
                  onClick={handleDownload}
                  className="bg-slate-800/80 hover:bg-slate-700 p-2 rounded-lg text-white shadow-md backdrop-blur-sm transition"
                  title="Download Image"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                  </svg>
                </button>
              )}
           </div>
           
           <button
             onClick={(e) => { e.stopPropagation(); handleGenerateImage(); }}
             disabled={page.isGenerating}
             className={`
               text-sm font-bold px-5 py-2.5 rounded-lg shadow-lg transition-transform active:scale-95 pointer-events-auto
               ${page.imageUrl 
                  ? 'bg-slate-800/90 text-white hover:bg-slate-700 backdrop-blur-sm' 
                  : 'bg-gradient-to-r from-blue-600 to-purple-600 text-white hover:from-blue-500 hover:to-purple-500'
               }
             `}
           >
             {page.isGenerating ? 'Generating...' : page.imageUrl ? 'Regenerate' : 'Generate Image'}
           </button>
        </div>

        {/* Error State */}
        {page.imageError && !page.isGenerating && (
          <div className="absolute inset-0 bg-black/90 flex items-center justify-center p-6 z-20 pointer-events-auto">
             <div className="text-center">
               <div className="text-red-500 text-4xl mb-2">⚠️</div>
               <p className="text-red-400 font-bold text-sm mb-4">{page.imageError}</p>
               <button 
                 onClick={(e) => { e.stopPropagation(); handleGenerateImage(); }}
                 className="bg-red-900/50 hover:bg-red-900 border border-red-800 text-red-100 px-4 py-2 rounded-lg transition"
               >
                 Try Again
               </button>
             </div>
          </div>
        )}
      </div>
    </div>
  );
};