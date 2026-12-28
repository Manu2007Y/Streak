import { type ReactNode } from 'react';

interface CardProps {
  children: ReactNode;
  className?: string;
}

export function Card({ children, className = '' }: CardProps) {
  return <section className={`surface-card p-5 sm:p-6 ${className}`}>{children}</section>;
}
