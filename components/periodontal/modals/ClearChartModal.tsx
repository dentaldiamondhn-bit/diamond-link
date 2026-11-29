'use client';

import { AlertTriangle, Eraser, X } from 'lucide-react';
import { Modal, ModalContent, ModalHeader, ModalTitle, ModalBody, ModalFooter } from '@/components/ui/Modal';
import { Button } from '@/components/ui/button';

interface ClearChartModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}

export function ClearChartModal({ open, onOpenChange, onConfirm }: ClearChartModalProps) {
  if (!open) return null;

  return (
    <Modal open={open} onOpenChange={onOpenChange} aria-labelledby="clear-chart-modal-title">
      <ModalContent className="max-h-[92vh] flex flex-col overflow-hidden">
        <ModalHeader>
          <ModalTitle id="clear-chart-modal-title">
            <span className="inline-flex items-center gap-2">
              <Eraser size={18} className="text-rose-500" />
              Limpiar todo el chart periodontal
            </span>
          </ModalTitle>
          <button onClick={() => onOpenChange(false)} aria-label="Cerrar" className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200">
            <X size={20} />
          </button>
        </ModalHeader>

        <ModalBody className="flex-1 overflow-y-auto space-y-4">
          <div className="flex items-start gap-3 rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50/60 dark:bg-rose-500/5 p-3">
            <AlertTriangle size={18} className="text-rose-500 shrink-0 mt-0.5" />
            <p className="text-sm text-rose-700 dark:text-rose-300">
              Esta acción se puede deshacer con el botón Deshacer (Ctrl+Z).
            </p>
          </div>

          <p className="text-sm text-zinc-600 dark:text-zinc-300">
            Se borrarán todos los valores de sondaje, margen gingival, sangrado, placa,
            movilidad, implantes y furcaciones. Los dientes se mantendrán presentes para
            poder configurar sus parámetros.
          </p>
        </ModalBody>

        <ModalFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button variant="destructive" onClick={onConfirm}>
            Limpiar todo
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}
