/**
 * FILE: js/pdf-bridge.js
 * PDF Bridge for Speed Reader
 * Uses Mozilla's PDF.js for parsing
 */

const PdfBridge = {
    pdf: null,
    pages: [],
    currentPageNum: 1,
    totalPages: 0,
    fileName: "",
    
    onPageReady: null,
    onMetadataReady: null,

    init: function() {
        if (window.pdfjsLib) {
            pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
        }
        console.log("PdfBridge Initialized");
    },

    loadBook: async function(fileData, fileName) {
        if (!window.pdfjsLib) {
            alert("PDF.js library not loaded.");
            return;
        }

        try {
            const loadingTask = pdfjsLib.getDocument({ data: fileData });
            this.pdf = await loadingTask.promise;
            this.totalPages = this.pdf.numPages;
            this.fileName = fileName || "PDF Document";
            this.currentPageNum = 1;

            // Build pages array for navigation
            this.pages = [];
            for (let i = 1; i <= this.totalPages; i++) {
                this.pages.push({
                    num: i,
                    label: `Page ${i}`
                });
            }

            // Get metadata if available
            const metadata = await this.pdf.getMetadata().catch(() => null);
            let title = this.fileName.replace(/\.pdf$/i, '');
            let author = "";
            
            if (metadata && metadata.info) {
                if (metadata.info.Title) title = metadata.info.Title;
                if (metadata.info.Author) author = metadata.info.Author;
            }

            if (this.onMetadataReady) {
                this.onMetadataReady(title, author, this.totalPages);
            }

            // Dispatch event similar to epub
            const event = new CustomEvent('pdfPagesLoaded', { detail: this.pages });
            document.dispatchEvent(event);

        } catch (err) {
            console.error("Error loading PDF:", err);
            alert("Error reading PDF file. Make sure it's a valid PDF.");
        }
    },

    loadPage: async function(pageNum) {
        if (!this.pdf) return;
        
        pageNum = parseInt(pageNum);
        if (pageNum < 1 || pageNum > this.totalPages) {
            console.error("Invalid page number:", pageNum);
            return;
        }

        this.currentPageNum = pageNum;

        try {
            const page = await this.pdf.getPage(pageNum);
            const textContent = await page.getTextContent();
            
            // Extract text items and join them
            let fullText = "";
            let lastY = null;
            
            textContent.items.forEach(item => {
                if (item.str) {
                    // Detect line breaks based on Y position change
                    if (lastY !== null && Math.abs(item.transform[5] - lastY) > 5) {
                        fullText += "\n";
                    }
                    fullText += item.str + " ";
                    lastY = item.transform[5];
                }
            });

            // Clean up the text
            fullText = fullText
                .replace(/\s+/g, ' ')           // Normalize whitespace
                .replace(/\n\s*\n/g, '\n\n')    // Normalize paragraph breaks
                .trim();

            if (this.onPageReady) {
                this.onPageReady(fullText || " ", pageNum, this.totalPages);
            }
            
        } catch (e) {
            console.error("Error loading page:", e);
            alert("Error loading page " + pageNum);
        }
    },

    findPhraseIndex: function(wordsArray, phrase) {
        if (!phrase || phrase.trim().length === 0) return -1;
        
        const rawTokens = phrase.trim().split(/\s+/);
        const targetTokens = rawTokens.map(t => 
            t.toLowerCase().replace(/[^\wáéíóúñü]/g, '')
        ).filter(t => t.length > 0);
        
        if (targetTokens.length === 0) return -1;

        for (let i = 0; i < wordsArray.length; i++) {
            const wordObj = wordsArray[i];
            if (wordObj.type === 'break') continue;
            
            const currentWord = wordObj.text.toLowerCase().replace(/[^\wáéíóúñü]/g, '');
            
            if (currentWord === targetTokens[0]) {
                let match = true;
                let tokenIdx = 1;
                let offset = 1;
                
                while (tokenIdx < targetTokens.length) {
                    if ((i + offset) >= wordsArray.length) { 
                        match = false; 
                        break; 
                    }

                    const nextWordObj = wordsArray[i + offset];
                    if (nextWordObj.type === 'break') { 
                        offset++; 
                        continue; 
                    }
                    
                    const nextWord = nextWordObj.text.toLowerCase().replace(/[^\wáéíóúñü]/g, '');
                    if (nextWord !== targetTokens[tokenIdx]) { 
                        match = false; 
                        break; 
                    }

                    tokenIdx++; 
                    offset++;
                }

                if (match) return i;
            }
        }
        return -1;
    },

    getPreviousPage: function() {
        if (this.currentPageNum > 1) return this.currentPageNum - 1;
        return null;
    },

    getNextPage: function() {
        if (this.currentPageNum < this.totalPages) return this.currentPageNum + 1;
        return null;
    }
};
