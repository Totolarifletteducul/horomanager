// Ajouts de PDFKit 0.21 absents des types @types/pdfkit (version navigateur).
declare module 'pdfkit' {
  export const PDFDocument: typeof import('pdfkit')
  export function registerStdFonts(...polices: unknown[]): void
}
declare module 'pdfkit/standard-fonts/Helvetica' { const police: unknown; export default police }
declare module 'pdfkit/standard-fonts/HelveticaBold' { const police: unknown; export default police }
