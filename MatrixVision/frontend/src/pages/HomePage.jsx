import React, { useState, useRef, useCallback } from 'react';
import { motion } from 'framer-motion';
import { SAMPLE_PHOTOS } from '../data/samples';
import Navbar from '../components/Navbar';
import HeroCurtainStage from '../components/HeroCurtainStage';
import HeroTensorScene from '../components/HeroTensorScene';
import ToastPill from '../components/ToastPill';
import BrandMark from '../components/BrandMark';

export default function HomePage() {
  const [showIntroScene, setShowIntroScene] = useState(true);
  const [activeTool, setActiveTool] = useState('adjust');
  const [activePhoto, setActivePhoto] = useState(SAMPLE_PHOTOS[0]);
  const [uploadedPhotos, setUploadedPhotos] = useState([]);
  const [isExpanded, setIsExpanded] = useState(false);
  const [toasts, setToasts] = useState([]);
  const [batchSignal, setBatchSignal] = useState(0);
  const [batchCount, setBatchCount] = useState(0);

  const stageContainerRef = useRef(null);

  const notify = useCallback((message, kind = 'check') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-2), { id, message, kind }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 2800);
  }, []);

  const handleUploadFile = useCallback((file) => {
    const objectUrl = URL.createObjectURL(file);
    const cleanName = file.name.replace(/\.[^.]+$/, '').slice(0, 20) || 'Uploaded Photo';
    const newSample = {
      id: `upload-${Date.now()}`,
      title: cleanName,
      subtitle: 'Custom Photo',
      category: 'Uploaded Image',
      src: objectUrl,
      file,
    };
    setUploadedPhotos((prev) => {
      const filtered = prev.filter((item) => item.title !== cleanName);
      return [newSample, ...filtered].slice(0, 4);
    });
    setActivePhoto(newSample);
  }, []);

  const handleNavigate = useCallback((e, href) => {
    e.preventDefault();
    if (href === '#explore') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const target = document.querySelector(href);
    target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  const handleToggleCanvas = useCallback(() => {
    setIsExpanded((prev) => {
      const next = !prev;
      if (next) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
      return next;
    });
  }, []);

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#0F172A] relative overflow-x-clip">
      {showIntroScene ? (
        <HeroTensorScene onComplete={() => setShowIntroScene(false)} />
      ) : (
        <>
          <div
            className="pointer-events-none fixed inset-0 -z-20"
            style={{
              background:
                'linear-gradient(180deg, #FAF9F6 0%, #FFFFFF 48%, #FAF9F6 100%)',
            }}
          />

          <Navbar
            isExpanded={isExpanded}
            onToggleCanvas={handleToggleCanvas}
            onNavigate={handleNavigate}
            onTriggerBatch={() => setBatchSignal((n) => n + 1)}
            onOpen3DIntro={() => setShowIntroScene(true)}
            batchCount={batchCount}
          />

          <motion.main
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          >
            <HeroCurtainStage
              activePhoto={activePhoto}
              uploadedPhotos={uploadedPhotos}
              onSelectPhoto={setActivePhoto}
              onUploadFile={handleUploadFile}
              activeTool={activeTool}
              onSelectTool={setActiveTool}
              isExpanded={isExpanded}
              stageContainerRef={stageContainerRef}
              onNotify={notify}
              batchSignal={batchSignal}
              onBatchCountChange={setBatchCount}
            />
          </motion.main>

          <footer className="max-w-6xl mx-auto px-4 sm:px-8 pb-10 pt-2">
            <div className="liquid-glass rounded-full px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-3 text-[13px] text-slate-600">
              <div className="flex items-center gap-2.5 font-display font-bold text-slate-900">
                <BrandMark className="w-6 h-6" />
                <span>MatrixVision Studio</span>
                <span className="text-slate-400 font-normal">&bull;</span>
                <span className="font-sans font-normal text-slate-500">
                  Read &bull; Transform &bull; Enhance &bull; Compress &bull; Analyze
                </span>
              </div>

              <div className="flex items-center gap-5">
                <button
                  type="button"
                  onClick={() => setShowIntroScene(true)}
                  className="hover:text-slate-950 transition-colors cursor-pointer"
                >
                  3D Intro
                </button>
                <a href="#explore" onClick={(e) => handleNavigate(e, '#explore')} className="hover:text-slate-950 transition-colors">
                  Studio
                </a>
                <a href="#insights" onClick={(e) => handleNavigate(e, '#insights')} className="hover:text-slate-950 transition-colors">
                  Insights
                </a>
              </div>
            </div>
          </footer>
        </>
      )}

      <ToastPill toasts={toasts} />
    </div>
  );
}
