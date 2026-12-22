import { Dialog, DialogContent, DialogHeader, DialogTitle } from './ui/dialog';

export interface HelpDialogProps {
	readonly open: boolean;
	readonly onOpenChange: (open: boolean) => void;
	readonly finalFocus: () => HTMLElement | null;
}

export function HelpDialog({ open, onOpenChange, finalFocus }: HelpDialogProps) {
	return (
		<Dialog open={open} onOpenChange={(nextOpen) => onOpenChange(nextOpen)}>
			<DialogContent finalFocus={finalFocus} className="gap-4 p-4 sm:p-6">
				<DialogHeader>
					<DialogTitle>Help</DialogTitle>
				</DialogHeader>
				<div className="space-y-2 text-sm text-popover-foreground">
					<p>
						Select subjects to see enrollment by day and time, plus the best 9 am–5 pm meeting
						windows by peak enrollment.
					</p>
					<p>The data comes from the Chico State Student Center. It updates daily.</p>
				</div>
			</DialogContent>
		</Dialog>
	);
}

export default HelpDialog;
