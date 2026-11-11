import { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';

// Adapted from Mailroom (app/src/StorySheet.tsx): the side panel a story opens in.
// Mailroom builds it on shadcn's Sheet; this one uses framer-motion, which ComeUnity already has.
export default function StorySheet({ open, onClose, label, children }: { open: boolean; onClose: () => void; label: string; children: React.ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div className="fixed inset-0 z-30 bg-black/60" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.aside
            role="dialog" aria-modal="true" aria-label={label}
            className="fixed inset-y-0 right-0 z-40 w-full overflow-y-auto border-l border-subtle bg-surface sm:max-w-xl"
            initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }} transition={{ type: 'spring', stiffness: 320, damping: 34 }}
          >
            <button onClick={onClose} aria-label="Close" className="absolute right-md top-md rounded-sm p-xs text-ink-tertiary hover:text-ink-primary"><X size={16} /></button>
            {children}
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
