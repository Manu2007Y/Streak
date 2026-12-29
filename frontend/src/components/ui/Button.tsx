import { motion, type HTMLMotionProps } from 'framer-motion';
import { type ReactNode } from 'react';

type ButtonVariant = 'primary' | 'outline' | 'ochre' | 'danger' | 'ghost';

interface ButtonProps extends Omit<HTMLMotionProps<'button'>, 'children'> {
  variant?: ButtonVariant;
  children: ReactNode;
  fullWidth?: boolean;
}

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    'bg-[var(--accent-jade)] text-white hover:bg-[var(--accent-jade-hover)] border border-transparent',
  outline:
    'bg-[var(--bg-elevated)] text-[var(--text-primary)] border border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]',
  ochre:
    'bg-[var(--accent-ochre)] text-white hover:bg-[var(--accent-ochre-hover)] border border-transparent',
  danger:
    'bg-[var(--accent-danger)] text-white hover:brightness-110 border border-transparent',
  ghost:
    'bg-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] border border-transparent',
};

export function Button({
  variant = 'outline',
  fullWidth = false,
  className = '',
  children,
  ...props
}: ButtonProps) {
  return (
    <motion.button
      whileTap={{ scale: 0.98 }}
      transition={{ duration: 0.15 }}
      className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2 rounded-[var(--radius-control)] font-medium text-xs sm:text-sm cursor-pointer select-none transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-jade)] disabled:opacity-50 disabled:cursor-not-allowed ${variantClasses[variant]} ${fullWidth ? 'w-full' : ''} ${className}`}
      {...props}
    >
      {children}
    </motion.button>
  );
}
