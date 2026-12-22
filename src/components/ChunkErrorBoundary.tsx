import { Component, type ReactNode } from 'react';
import { cn } from 'cn';
import { Button } from './ui/button';

export interface ChunkErrorBoundaryProps {
	readonly children: ReactNode;
	readonly className?: string;
	readonly onError?: () => void;
	readonly onDismiss?: () => void;
}

interface ChunkErrorBoundaryState {
	readonly failed: boolean;
}

export class ChunkErrorBoundary extends Component<
	ChunkErrorBoundaryProps,
	ChunkErrorBoundaryState
> {
	override state: ChunkErrorBoundaryState = {
		failed: false
	};

	static getDerivedStateFromError(): ChunkErrorBoundaryState {
		return { failed: true };
	}

	override componentDidCatch(): void {
		this.props.onError?.();
	}

	override render(): ReactNode {
		if (!this.state.failed) {
			return this.props.children;
		}
		return (
			<div
				role="alert"
				className={cn(
					'flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive dark:border-red-400/30 dark:bg-red-950/30 dark:text-red-400',
					this.props.className
				)}
			>
				<span>Failed to load</span>
				<div className="flex items-center gap-2">
					{this.props.onDismiss && (
						<Button variant="ghost" size="sm" onClick={this.props.onDismiss}>
							Dismiss
						</Button>
					)}
					<Button variant="outline" size="sm" onClick={() => window.location.reload()}>
						Reload
					</Button>
				</div>
			</div>
		);
	}
}
