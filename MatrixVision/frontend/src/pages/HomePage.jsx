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

  const stageContainerRef = useRef(null);

  const notify = useCallback((message, kind = 'check') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-2), { id, message, kind }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 2600);
  }, []);

  const handleUploadFile = useCallback((file) => {
    const objectUrl = URL.createObjectURL(file);
    const cleanName = file.name.replace(/\.[^.]+$/, '').slice(0, 20) || 'Uploaded Photo';
    const newSample = {
      id: `upload-${Date.now()}`,
      title: cleanName,
      subtitle: 'Custom Photo',
      src: objectUrl,
      file,
    };
    setUploadedPhotos((prev) => {
      const filtered = prev.filter((item) => item.title !== cleanName);
      return [newSample, ...filtered].slice(0, 4);
    });
    setActivePhoto(newSample);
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
            />
          </motion.main>

          <footer className="max-w-6xl mx-auto px-4 sm:px-8 pb-10 pt-2">
            <div className="liquid-glass rounded-full px-6 py-4 flex items-center justify-center text-[13px] text-slate-600">
              <div className="flex flex-wrap items-center justify-center gap-2.5 font-display font-bold text-slate-900">
                <BrandMark className="w-6 h-6" />
                <span>MatrixVision Studio</span>
                <span className="text-slate-400 font-normal">&bull;</span>
                <span className="font-sans font-normal text-slate-500">
                  Interactive Image Processing &amp; Matrix Representation
                </span>
              </div>
            </div>
          </footer>
        </>
      )}

      <ToastPill toasts={toasts} />
    </div>
  );
}
