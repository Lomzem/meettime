import { twMerge, type ClassNameValue } from 'tailwind-merge';

export function cn(...inputs: readonly ClassNameValue[]): string {
	return twMerge(...inputs);
}

export type Without<T, K extends PropertyKey> = {
	[P in keyof T as P extends K ? never : P]: T[P];
};
