// What the app's classic scripts share beyond their own top-level names, and a looser DOM: the code
// reads elements it made itself (e.target.closest(...).dataset...), so the checker is told to trust
// that and keep its attention on names that don't exist and calls with the wrong arguments.
interface Window { FP: any; webkitAudioContext: any; }
declare var FP: any;
interface EventTarget { closest(sel: string): any; matches(sel: string): boolean; dataset: any; value: any; checked: boolean; files: any; classList: DOMTokenList; parentElement: any; isConnected: boolean; tagName: string; id: string; }
interface Element { dataset: any; style: CSSStyleDeclaration; hidden: boolean; focus(o?: any): void; blur(): void; click(): void; value: any; checked: boolean; disabled: boolean; files: any; offsetHeight: number; offsetWidth: number; offsetTop: number; offsetLeft: number; offsetParent: any; inert: boolean; title: string; select(): void; requestSubmit(): void; selectionStart: number; selectionEnd: number; setSelectionRange(a: number, b: number): void; }
interface HTMLFormControlsCollection { [name: string]: any; }
interface Navigator { audioSession?: any; standalone?: boolean; }
