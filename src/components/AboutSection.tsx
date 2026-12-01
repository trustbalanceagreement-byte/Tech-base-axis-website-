import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { NavSection } from '../types';
import { TechBaseAxisLogo } from './TechBaseAxisLogo';
import founderImage from '../assets/images/bikram-ghosh-lead-architect-kolkata.webp';
import companyCoverAiImage from '../assets/images/tech-base-axis-engineering-hq-kolkata.webp';
import { 
  ArrowUpRight, 
  Gem, 
  RefreshCw, 
  Send, 
  Code2, 
  Layers, 
  CheckCircle2, 
  ShieldCheck, 
  Cpu, 
  Zap, 
  ExternalLink,
  Pointer
} from 'lucide-react';

interface AboutSectionProps {
  onNavigate: (section: NavSection) => void;
  onExplorePackages?: () => void;
}

export const AboutSection: React.FC<AboutSectionProps> = ({
  onNavigate,
  onExplorePackages
}) => {
  const [isCompanyMode, setIsCompanyMode] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  // Flip hint effect: shows whenever the user loads or refreshes the page
  const [showHintEffect, setShowHintEffect] = useState(true);

  // Clear any old permanent localStorage flag so refresh always triggers the effect
  useEffect(() => {
    try {
      localStorage.removeItem('tba_about_flip_hint_seen');
    } catch (_) {}
  }, []);

  const dismissHintEffect = () => {
    setShowHintEffect(false);
  };

  useEffect(() => {
    if (showHintEffect) {
      // Auto-dismiss gently after 15 seconds if card is not tapped
      const timer = setTimeout(() => {
        dismissHintEffect();
      }, 15000);
      return () => clearTimeout(timer);
    }
  }, [showHintEffect]);

  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    setPrefersReducedMotion(mediaQuery.matches);
    const listener = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    mediaQuery.addEventListener('change', listener);
    return () => mediaQuery.removeEventListener('change', listener);
  }, []);

  const handleToggle = () => {
    dismissHintEffect();
    setIsCompanyMode((prev) => !prev);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      handleToggle();
    }
  };

  return (
    <section 
      id="about-section"
      className="relative w-full max-w-7xl mx-auto px-1.5 sm:px-6 lg:px-8 py-4 sm:py-6"
    >
      <div className="bg-[#0e0e11] rounded-xl sm:rounded-2xl border border-neutral-800/80 overflow-hidden shadow-2xl relative">
        
        {/* Subtle Ambient Grid Background Accent */}
        <div 
          className="absolute inset-0 pointer-events-none opacity-[0.03] bg-[radial-gradient(#ffffff_1px,transparent_1px)] [background-size:24px_24px]"
          aria-hidden="true"
        />
        <div 
          className="absolute top-0 right-1/4 w-96 h-96 bg-red-600/5 rounded-full blur-3xl pointer-events-none"
          aria-hidden="true"
        />

        {/* ============================================================ */}
        {/* HERO / PAGE HEADER AREA                                      */}
        {/* ============================================================ */}
        <div className="relative border-b border-neutral-800/70 px-4 sm:px-8 lg:px-10 py-2 sm:py-2.5 bg-gradient-to-b from-[#141419] to-[#0e0e11]">
          <div className="flex items-center justify-between">
            <div>
              {/* Dynamic Main Heading */}
              <div className="overflow-hidden flex items-center">
                <AnimatePresence mode="wait">
                  <motion.h2
                    key={isCompanyMode ? 'heading-company' : 'heading-personal'}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                    className="font-display text-lg sm:text-2xl lg:text-3xl text-white font-black tracking-tight uppercase leading-none"
                  >
                    {isCompanyMode ? 'About Company' : 'About Me'}
                  </motion.h2>
                </AnimatePresence>
              </div>
            </div>
          </div>
        </div>

        {/* ============================================================ */}
        {/* TWO-COLUMN LAYOUT: 3D CARD (LEFT) + RICH CONTENT (RIGHT)      */}
        {/* ============================================================ */}
        <div className="px-4 sm:px-8 lg:px-10 py-8 sm:py-12 lg:py-14">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
            
            {/* -------------------------------------------------------- */}
            {/* LEFT COLUMN: 3D FLIPPABLE IMAGE CARD                     */}
            {/* -------------------------------------------------------- */}
            <div className="lg:col-span-5 flex flex-col items-center justify-center">
              <div 
                className="w-full max-w-[360px] sm:max-w-[400px] [perspective:1200px]"
              >
                {/* 3D Flipper Container */}
                <div
                  id="about-card-flipper"
                  role="button"
                  tabIndex={0}
                  aria-label={isCompanyMode ? 'Currently showing Tech Base Axis company card. Click or press Enter to flip to Bikram Ghosh personal photo.' : 'Currently showing Bikram Ghosh personal photo. Click or press Enter to flip to Tech Base Axis company card.'}
                  onClick={handleToggle}
                  onKeyDown={handleKeyDown}
                  className="relative w-full aspect-[4/5] rounded-2xl cursor-pointer group focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
                  style={{
                    transformStyle: 'preserve-3d',
                    transition: prefersReducedMotion 
                      ? 'opacity 0.3s ease' 
                      : 'transform 0.85s cubic-bezier(0.23, 1, 0.32, 1)',
                    transform: isCompanyMode ? 'rotateY(180deg)' : 'rotateY(0deg)',
                  }}
                >

                  {/* =================================================== */}
                  {/* FRONT SIDE: BIKRAM GHOSH PERSONAL PHOTO             */}
                  {/* =================================================== */}
                  <div 
                    className="absolute inset-0 w-full h-full rounded-2xl overflow-hidden bg-neutral-900 border border-neutral-800/90 shadow-2xl flex flex-col group-hover:border-red-600/40 group-hover:scale-[1.01] transition-all duration-300"
                    style={{
                      backfaceVisibility: 'hidden',
                      WebkitBackfaceVisibility: 'hidden',
                    }}
                    itemScope
                    itemType="https://schema.org/Person"
                    itemID="https://www.tbaonline.online/#founder"
                  >
                    <meta itemProp="name" content="Bikram Ghosh" />
                    <meta itemProp="alternateName" content="bik.ram737" />
                    <meta itemProp="jobTitle" content="Founder, TECH BASE AXIS" />
                    <link itemProp="url" href="https://www.tbaonline.online/" />
                    <link itemProp="sameAs" href="https://www.instagram.com/bik.ram737/" />
                    <link itemProp="sameAs" href="https://www.linkedin.com/in/tech-base-axis-b19b30411" />
                    <link itemProp="sameAs" href="https://www.facebook.com/share/14k5nbF6FpS/" />

                    {/* Background Radial Glow */}
                    <div className="absolute inset-0 bg-gradient-to-t from-black via-black/30 to-transparent z-10" />
                    
                    {/* Founder Photo */}
                    <img
                      src="/bikram-ghosh-lead-architect-kolkata.webp"
                      onError={(e) => {
                        e.currentTarget.onerror = null;
                        e.currentTarget.src = founderImage;
                      }}
                      alt="Bikram Ghosh, founder of TECH BASE AXIS, featured in the About section"
                      title="Bikram Ghosh, founder of TECH BASE AXIS"
                      width={1086}
                      height={1448}
                      itemProp="image"
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover object-top filter grayscale contrast-125 brightness-95 group-hover:contrast-110 group-hover:brightness-100 transition-all duration-500"
                    />

                    {/* Bottom Info Overlay */}
                    <div className="absolute bottom-0 inset-x-0 p-4 sm:p-5 z-20 space-y-1">
                      <div className="flex items-center text-xs font-mono text-neutral-400">
                        <span>Founder</span>
                      </div>
                      <h3 className="text-lg sm:text-xl font-bold text-white font-display">
                        Bikram Ghosh
                      </h3>
                      <p className="text-xs text-neutral-300 font-mono">
                        Web Developer & Digital Systems Architect
                      </p>
                    </div>

                    {/* INTERACTIVE 1-TIME FLIP HINT EFFECT (Matches user reference screenshot) */}
                    <AnimatePresence>
                      {showHintEffect && !isCompanyMode && (
                        <motion.div
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          exit={{ opacity: 0 }}
                          transition={{ duration: 0.4 }}
                          className="absolute inset-0 pointer-events-none z-30 select-none overflow-visible"
                        >
                          {/* SVG Curved Dashed Line matching exact arc from screenshot */}
                          <svg
                            viewBox="0 0 100 125"
                            className="absolute inset-0 w-full h-full overflow-visible"
                            preserveAspectRatio="none"
                          >
                            <defs>
                              <filter id="about-hint-shadow" x="-30%" y="-30%" width="160%" height="160%">
                                <feDropShadow dx="0" dy="1" stdDeviation="1.2" floodColor="#000000" floodOpacity="0.85" />
                              </filter>
                            </defs>
                            <path
                              d="M 91 10 C 80 40 80 85 91 114"
                              fill="none"
                              stroke="#ffffff"
                              strokeWidth="1.0"
                              strokeDasharray="2.6 2.2"
                              strokeLinecap="round"
                              filter="url(#about-hint-shadow)"
                              className="opacity-90"
                            />
                          </svg>

                          {/* Hand Pointer Gesture Icon on the Arc */}
                          <div 
                            className="absolute right-[14%] top-[54%] -translate-y-1/2 flex items-center justify-center pointer-events-none"
                            style={{ filter: 'drop-shadow(0 2px 6px rgba(0,0,0,0.9))' }}
                          >
                            {/* Fingertip tap ripple ring */}
                            <motion.div
                              animate={{
                                scale: [0.6, 1.8],
                                opacity: [0.85, 0],
                              }}
                              transition={{
                                duration: 1.5,
                                repeat: Infinity,
                                ease: 'easeOut',
                              }}
                              className="absolute -top-0.5 -left-0.5 w-5 h-5 rounded-full border border-white/80"
                            />

                            {/* Pointer Hand with gentle tap motion */}
                            <motion.div
                              animate={{
                                scale: [1, 0.88, 1],
                                rotate: [-4, 2, -4],
                              }}
                              transition={{
                                duration: 1.5,
                                repeat: Infinity,
                                ease: 'easeInOut',
                              }}
                              className="text-white"
                            >
                              <Pointer className="w-7 h-7 sm:w-8 sm:h-8 text-white fill-black/35 drop-shadow-md" strokeWidth={1.8} />
                            </motion.div>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>

                  {/* =================================================== */}
                  {/* BACK SIDE: TECH BASE AXIS COMPANY AI COVER PHOTO   */}
                  {/* =================================================== */}
                  <div 
                    className="absolute inset-0 w-full h-full rounded-2xl overflow-hidden bg-[#0a0a0d] border border-red-950/60 shadow-2xl group-hover:border-red-600/50 group-hover:scale-[1.01] transition-all duration-300"
                    style={{
                      backfaceVisibility: 'hidden',
                      WebkitBackfaceVisibility: 'hidden',
                      transform: 'rotateY(180deg)',
                    }}
                  >
                    {/* Full Card AI Photo */}
                    <img
                      src={companyCoverAiImage}
                      alt="TECH BASE AXIS web development, app engineering, and digital solutions studio in Kolkata, West Bengal"
                      title="TECH BASE AXIS (TBA) — Digital Solutions & Engineering"
                      width={661}
                      height={377}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover object-center filter brightness-100 contrast-110 group-hover:scale-105 transition-transform duration-700 ease-out"
                    />

                    {/* Gradient Overlay for Sleek Obsidian Theme Depth */}
                    <div 
                      className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-black/40 pointer-events-none" 
                      aria-hidden="true" 
                    />

                    {/* Subtle Red Rim Highlight on bottom */}
                    <div className="absolute inset-x-0 bottom-0 h-1 bg-gradient-to-r from-transparent via-[#e61e2b] to-transparent opacity-80" />
                  </div>

                </div>
              </div>
            </div>

            {/* -------------------------------------------------------- */}
            {/* RIGHT COLUMN: SYNCHRONIZED TEXT CONTENT & ACTION BUTTON   */}
            {/* -------------------------------------------------------- */}
            <div className="lg:col-span-7">
              <AnimatePresence mode="wait">
                {!isCompanyMode ? (
                  /* =================================================== */
                  /* SECTION 1 CONTENT: ABOUT ME (BIKRAM GHOSH)          */
                  /* =================================================== */
                  <motion.div
                    key="content-personal"
                    initial={{ opacity: 0, y: 16 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -16 }}
                    transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                    className="space-y-5"
                  >
                    {/* Small Eyebrow Label */}
                    <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-neutral-900 border border-neutral-800 text-xs font-mono uppercase tracking-wider text-[#e61e2b] font-semibold">
                      <span aria-hidden="true" className="text-[#e61e2b] font-mono font-black leading-none tracking-tighter shrink-0">//</span>
                      <span className="font-bold font-['Times_New_Roman',_Times,_serif]">About Me</span>
                    </div>

                    {/* Main Heading */}
                    <h3 className="font-display text-xl sm:text-2xl lg:text-3xl text-white font-bold tracking-tight leading-snug">
                      Building Digital Experiences That Make an Impact
                    </h3>

                    {/* Professional Paragraph */}
                    <p className="text-sm sm:text-base text-neutral-300 leading-relaxed font-normal">
                      Hi, I’m Bikram Ghosh, a Professional And Experience web developer passionate about creating modern, responsive and high-performance websites. I focus on combining clean design, smooth user experiences and powerful web technologies to build digital experiences that are both visually impressive and functional.
                    </p>

                    {/* Quick Core Strengths Grid */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                      <div className="flex items-start gap-3 p-3 rounded-xl bg-neutral-900/60 border border-neutral-800">
                        <Code2 className="w-5 h-5 text-[#e61e2b] mt-0.5 shrink-0" />
                        <div>
                          <div className="text-xs font-mono uppercase text-neutral-400">Architecture</div>
                          <div className="text-sm font-semibold text-white">Clean & High-Performance</div>
                        </div>
                      </div>

                      <div className="flex items-start gap-3 p-3 rounded-xl bg-neutral-900/60 border border-neutral-800">
                        <Zap className="w-5 h-5 text-[#e61e2b] mt-0.5 shrink-0" />
                        <div>
                          <div className="text-xs font-mono uppercase text-neutral-400">User Experience</div>
                          <div className="text-sm font-semibold text-white">Responsive & Visually Fluid</div>
                        </div>
                      </div>
                    </div>

                    {/* Contact Me Button */}
                    <div className="pt-2 flex flex-wrap items-center gap-4">
                      <button
                        type="button"
                        id="about-contact-me-btn"
                        onClick={() => onNavigate('contact')}
                        className="inline-flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-full bg-[#e61e2b] hover:bg-red-500 text-white font-semibold text-sm transition-all shadow-[0_0_25px_rgba(230,30,43,0.4)] hover:shadow-[0_0_35px_rgba(230,30,43,0.6)] active:scale-95 cursor-pointer"
                      >
                        <Send className="w-4 h-4" />
                        <span>Contact Me</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleToggle}
                        className="inline-flex items-center gap-2 text-xs font-mono text-neutral-400 hover:text-white transition-colors cursor-pointer"
                      >
                        <span>Learn about Tech Base Axis</span>
                        <ArrowUpRight className="w-3.5 h-3.5 text-[#e61e2b]" />
                      </button>
                    </div>
                  </motion.div>
                ) : (
                  /* =================================================== */
                  /* SECTION 2 CONTENT: ABOUT COMPANY (TECH BASE AXIS)   */
                  /* =================================================== */
                  <motion.div
                    key="content-company"
                    initial={{ opacity: 0, y: 16 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -16 }}
                    transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                    className="space-y-6"
                  >
                    {/* Small Eyebrow Label */}
                    <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-neutral-900 border border-neutral-800 text-xs font-mono uppercase tracking-wider text-[#e61e2b] font-semibold">
                      <span aria-hidden="true" className="text-[#e61e2b] font-mono font-black leading-none tracking-tighter shrink-0">//</span>
                      <span className="font-bold font-['Times_New_Roman',_Times,_serif]">About Company</span>
                    </div>

                    {/* Main Heading */}
                    <h3 className="font-display text-xl sm:text-2xl lg:text-3xl text-white font-bold tracking-tight leading-snug">
                      Technology Built Around Your Vision
                    </h3>

                    {/* Company Description 1 */}
                    <p className="text-sm sm:text-base text-neutral-300 leading-relaxed font-normal">
                      Tech Base Axis is a modern web development company dedicated to building professional, responsive and high-performance websites. We combine modern UI/UX design, clean development practices, responsive layouts and smooth interactive experiences to help businesses establish a strong digital presence.
                    </p>

                    {/* Company Description 2 */}
                    <p className="text-sm sm:text-base text-neutral-300 leading-relaxed font-normal">
                      At Tech Base Axis, we transform ideas into functional digital products through thoughtful design, modern technologies and user-focused development. Every project is built with attention to performance, usability, responsiveness and visual quality.
                    </p>

                    {/* Key Company Value Drivers */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                      <div className="flex items-start gap-3 p-3 rounded-xl bg-neutral-900/60 border border-neutral-800">
                        <Layers className="w-5 h-5 text-[#e61e2b] mt-0.5 shrink-0" />
                        <div>
                          <div className="text-xs font-mono uppercase text-neutral-400">Digital Solutions</div>
                          <div className="text-sm font-semibold text-white">Full-Stack Web & UI/UX</div>
                        </div>
                      </div>

                      <div className="flex items-start gap-3 p-3 rounded-xl bg-neutral-900/60 border border-neutral-800">
                        <ShieldCheck className="w-5 h-5 text-[#e61e2b] mt-0.5 shrink-0" />
                        <div>
                          <div className="text-xs font-mono uppercase text-neutral-400">Quality Standard</div>
                          <div className="text-sm font-semibold text-white">Performance & Usability</div>
                        </div>
                      </div>
                    </div>

                    {/* Explore Tech Base Axis Button */}
                    <div className="pt-2 flex flex-wrap items-center gap-4">
                      <button
                        type="button"
                        id="about-explore-company-btn"
                        onClick={() => {
                          if (onExplorePackages) {
                            onExplorePackages();
                          } else {
                            onNavigate('packages');
                          }
                        }}
                        className="inline-flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-full bg-[#e61e2b] hover:bg-red-500 text-white font-semibold text-sm transition-all shadow-[0_0_25px_rgba(230,30,43,0.4)] hover:shadow-[0_0_35px_rgba(230,30,43,0.6)] active:scale-95 cursor-pointer"
                      >
                        <span>Explore Tech Base Axis</span>
                        <ArrowUpRight className="w-4 h-4" />
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

          </div>
        </div>

      </div>
    </section>
  );
};
