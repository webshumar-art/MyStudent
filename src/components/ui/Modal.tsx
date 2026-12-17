import React from 'react';
import { GlobalModal, type GlobalModalProps } from './GlobalModalSystem.tsx';

export interface ModalProps extends Omit<GlobalModalProps, 'title'> {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  children: React.ReactNode;
  maxWidthClass?: string;
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  maxWidthClass = 'max-w-lg',
  ...rest
}: ModalProps) {
  return (
    <GlobalModal
      open={open}
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      maxWidthClass={maxWidthClass}
      {...rest}
    >
      {children}
    </GlobalModal>
  );
}

export {
  GlobalModal,
  ModalHeader,
  ModalContent,
  ModalFooter,
  ModalStepIndicator,
  ModalFormField,
  ModalSelect,
  ModalOptionCard,
  ModalConfirmation,
  ModalSuccess,
  ModalLoading,
  ModalError,
  useModalWizardState,
} from './GlobalModalSystem.tsx';
