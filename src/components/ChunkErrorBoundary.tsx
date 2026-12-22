import { Component, type ReactNode } from 'react';
import { cn } from 'cn';
import { Button } from './ui/button';

export interface ChunkErrorBoundaryProps {
	readonly children: ReactNode;
	readonly className?: string;
	readonly onError?: () => void;
	readonly onDismiss?: () => void;
	readonly resetKey?: string | number;
}

interface ChunkErrorBoundaryState {
	readonly failed: boolean;
	readonly prevResetKey: string | number | undefined;
}

export class ChunkErrorBoundary extends Component<
	ChunkErrorBoundaryProps,
	ChunkErrorBoundaryState
> {
	override state: ChunkErrorBoundaryState = {
		failed: false,
		prevResetKey: this.props.resetKey
	};

	static getDerivedStateFromError(): Partial<ChunkErrorBoundaryState> {
		return { failed: true };
	}

	static getDerivedStateFromProps(
		props: ChunkErrorBoundaryProps,
		state: ChunkErrorBoundaryState
	): ChunkErrorBoundaryState | null {
		if (props.resetKey !== state.prevResetKey) {
			return { failed: false, prevResetKey: props.resetKey };
		}
		return null;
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
					'flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive',
					this.props.className
				)}
			>
				<span>Could not load this section. Reload to try again.</span>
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
