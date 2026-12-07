import type { Ref } from 'react';

export type BirthDatePickerHandle = {
  focus: () => void;
  open: () => void;
};

export type BirthDatePickerProps = {
  ref?: Ref<BirthDatePickerHandle>;
  rotulo?: string;
  placeholder?: string;
  value: string;
  onChange: (isoDate: string) => void;
  erro?: string;
  disabled?: boolean;
};
