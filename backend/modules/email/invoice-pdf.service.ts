import fs from 'fs';
import path from 'path';
import PDFDocument from 'pdfkit';

export interface InvoicePdfInput {
    orderCode: string;
    date: string;
    customerName: string;
    customerEmail: string;
    itemName: string;
    amountVnd: number;
    originalAmountVnd?: number | null;
    discountVnd?: number;
    voucherLabel?: string | null;
    paymentMethod: string;
    status: 'PAID' | 'PENDING' | 'FAILED' | 'CANCELLED' | string;
}

const FONT_REGULAR = require.resolve('dejavu-fonts-ttf/ttf/DejaVuSans.ttf');
const FONT_BOLD = require.resolve('dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf');
const FONT_MONO = require.resolve('dejavu-fonts-ttf/ttf/DejaVuSansMono.ttf');

function resolveWhaleLogoPath(): string | null {
    const candidates = [
        path.resolve(__dirname, '../../../frontend/public/assets/favicon_whale.png'),
        path.resolve(process.cwd(), '../frontend/public/assets/favicon_whale.png'),
        path.resolve(process.cwd(), 'frontend/public/assets/favicon_whale.png'),
    ];
    for (const p of candidates) {
        if (fs.existsSync(p)) return p;
    }
    return null;
}

function formatVnd(amount: number): string {
    return `${Math.round(Number(amount || 0)).toLocaleString('vi-VN')} ₫`;
}

/**
 * Tạo file PDF Hóa đơn điện tử (chuẩn khổ A4) dùng font DejaVu Unicode hỗ trợ đầy đủ tiếng Việt
 */
export async function generateInvoicePdfBuffer(input: InvoicePdfInput): Promise<Buffer> {
    return new Promise((resolve, reject) => {
        try {
            const doc = new PDFDocument({
                size: 'A4',
                margin: 42,
                info: {
                    Title: `Invoice_${input.orderCode}`,
                    Author: 'LEXICORE',
                    Subject: `Hóa đơn điện tử LexiCore #${input.orderCode}`,
                },
            });

            const chunks: Buffer[] = [];
            doc.on('data', (chunk: Buffer) => chunks.push(chunk));
            doc.on('end', () => resolve(Buffer.concat(chunks)));
            doc.on('error', reject);

            doc.registerFont('Sans', FONT_REGULAR);
            doc.registerFont('SansBold', FONT_BOLD);
            doc.registerFont('Mono', FONT_MONO);

            const pageWidth = doc.page.width;
            const left = 42;
            const right = pageWidth - 42;
            const contentWidth = right - left;

            const discountVnd = Math.max(0, Math.round(Number(input.discountVnd || 0)));
            const hasDiscount = discountVnd > 0;
            const subtotalVnd = hasDiscount
                ? Math.round(Number(input.originalAmountVnd || input.amountVnd + discountVnd))
                : Math.round(input.amountVnd);
            const discountLabel = input.voucherLabel || 'Voucher ưu đãi';

            // 1. HEADER: Logo + Thương hiệu (Trái) & Tiêu đề Hóa đơn (Phải)
            const logoPath = resolveWhaleLogoPath();
            if (logoPath) {
                try {
                    doc.image(logoPath, left, 42, { width: 42, height: 42 });
                } catch {
                    doc.roundedRect(left, 42, 42, 42, 8).fill('#2563eb');
                    doc.fillColor('#ffffff').font('SansBold').fontSize(15).text('LC', left + 9, 55);
                }
            } else {
                doc.roundedRect(left, 42, 42, 42, 8).fill('#2563eb');
                doc.fillColor('#ffffff').font('SansBold').fontSize(15).text('LC', left + 9, 55);
            }

            doc.fillColor('#0f172a').font('SansBold').fontSize(18).text('LEXICORE', left + 54, 44);
            doc.fillColor('#64748b').font('Sans').fontSize(9.5).text('Nền tảng học tiếng Anh thông minh bằng AI', left + 54, 67);

            doc.fillColor('#2563eb').font('SansBold').fontSize(15).text('HÓA ĐƠN ĐIỆN TỬ', left, 42, {
                width: contentWidth,
                align: 'right',
            });
            doc.fillColor('#64748b').font('Sans').fontSize(8.5).text('ELECTRONIC INVOICE', left, 61, {
                width: contentWidth,
                align: 'right',
            });
            doc.fillColor('#0f172a').font('SansBold').fontSize(9.5).text(`Mã hóa đơn: Invoice_${input.orderCode}`, left, 74, {
                width: contentWidth,
                align: 'right',
            });
            doc.fillColor('#64748b').font('Sans').fontSize(9).text(`Ngày lập: ${input.date}`, left, 88, {
                width: contentWidth,
                align: 'right',
            });

            // Đường kẻ xanh phân tách header
            doc.moveTo(left, 108).lineTo(right, 108).lineWidth(2).strokeColor('#2563eb').stroke();

            // 2. KHỐI THÔNG TIN ĐƠN VỊ CUNG CẤP & KHÁCH HÀNG
            const infoBoxY = 124;
            const infoBoxH = 98;
            doc.roundedRect(left, infoBoxY, contentWidth, infoBoxH, 6).fillAndStroke('#f8fafc', '#e2e8f0');

            const midX = left + contentWidth / 2;
            doc.moveTo(midX, infoBoxY + 12).lineTo(midX, infoBoxY + infoBoxH - 12).lineWidth(1).strokeColor('#e2e8f0').stroke();

            // Bên trái: Đơn vị cung cấp
            const sellerX = left + 14;
            doc.fillColor('#64748b').font('SansBold').fontSize(8.5).text('ĐƠN VỊ CUNG CẤP DỊCH VỤ', sellerX, infoBoxY + 12);
            doc.fillColor('#0f172a').font('SansBold').fontSize(9.5).text('CÔNG TY CỔ PHẦN CÔNG NGHỆ LEXICORE', sellerX, infoBoxY + 26, { width: contentWidth / 2 - 24 });
            doc.fillColor('#475569').font('Sans').fontSize(8.5).text('Mã số thuế: 52300055_52300054', sellerX, infoBoxY + 42);
            doc.text('Địa chỉ: LexiCore Tower, P. Tân Hưng, TP. HCM', sellerX, infoBoxY + 55, { width: contentWidth / 2 - 24 });
            doc.text('Hotline: 52300055 52300044 | support@lexicore.site', sellerX, infoBoxY + 68, { width: contentWidth / 2 - 24 });

            // Bên phải: Thông tin khách hàng
            const buyerX = midX + 14;
            doc.fillColor('#64748b').font('SansBold').fontSize(8.5).text('THÔNG TIN KHÁCH HÀNG', buyerX, infoBoxY + 12);
            doc.fillColor('#0f172a').font('SansBold').fontSize(10).text(input.customerName || 'Học viên LexiCore', buyerX, infoBoxY + 26, { width: contentWidth / 2 - 24 });
            doc.fillColor('#475569').font('Sans').fontSize(8.5).text(`Email: ${input.customerEmail || 'hocvien@lexicore.site'}`, buyerX, infoBoxY + 42, { width: contentWidth / 2 - 24 });
            doc.text(`Mã giao dịch: #${input.orderCode}`, buyerX, infoBoxY + 55);
            doc.text(`Phương thức: ${input.paymentMethod}`, buyerX, infoBoxY + 68, { width: contentWidth / 2 - 24 });

            // 3. BẢNG DỊCH VỤ
            const tableY = infoBoxY + infoBoxH + 22;
            const colSttW = 36;
            const colUnitW = 46;
            const colQtyW = 38;
            const colPriceW = 100;
            const colTotalW = 105;
            const colDescW = contentWidth - colSttW - colUnitW - colQtyW - colPriceW - colTotalW;

            // Header bảng
            doc.roundedRect(left, tableY, contentWidth, 26, 4).fill('#0f172a');
            doc.fillColor('#ffffff').font('SansBold').fontSize(8.5);
            doc.text('STT', left, tableY + 8, { width: colSttW, align: 'center' });
            doc.text('Tên dịch vụ / Gói sản phẩm', left + colSttW + 6, tableY + 8, { width: colDescW - 10 });
            doc.text('ĐVT', left + colSttW + colDescW, tableY + 8, { width: colUnitW, align: 'center' });
            doc.text('SL', left + colSttW + colDescW + colUnitW, tableY + 8, { width: colQtyW, align: 'center' });
            doc.text('Đơn giá', left + colSttW + colDescW + colUnitW + colQtyW, tableY + 8, { width: colPriceW - 6, align: 'right' });
            doc.text('Thành tiền', left + colSttW + colDescW + colUnitW + colQtyW + colPriceW, tableY + 8, { width: colTotalW - 10, align: 'right' });

            // Dòng chi tiết
            const rowY = tableY + 26;
            const rowH = hasDiscount ? 62 : 48;
            doc.rect(left, rowY, contentWidth, rowH).fill('#ffffff');
            doc.moveTo(left, rowY + rowH).lineTo(right, rowY + rowH).lineWidth(1).strokeColor('#e2e8f0').stroke();

            doc.fillColor('#64748b').font('SansBold').fontSize(9.5).text('01', left, rowY + 14, { width: colSttW, align: 'center' });
            doc.fillColor('#0f172a').font('SansBold').fontSize(10).text(input.itemName, left + colSttW + 6, rowY + 11, { width: colDescW - 12 });
            doc.fillColor('#64748b').font('Sans').fontSize(8.5).text('Kích hoạt dịch vụ trên hệ thống LexiCore', left + colSttW + 6, rowY + 26, { width: colDescW - 12 });
            if (hasDiscount) {
                doc.fillColor('#059669').font('SansBold').fontSize(8.5).text(
                    `Áp dụng ưu đãi: ${discountLabel} (-${formatVnd(discountVnd)})`,
                    left + colSttW + 6,
                    rowY + 40,
                    { width: colDescW - 12 }
                );
            }

            doc.fillColor('#475569').font('Sans').fontSize(9.5).text('Gói', left + colSttW + colDescW, rowY + 14, { width: colUnitW, align: 'center' });
            doc.fillColor('#0f172a').font('SansBold').fontSize(9.5).text('1', left + colSttW + colDescW + colUnitW, rowY + 14, { width: colQtyW, align: 'center' });
            doc.fillColor('#475569').font('Sans').fontSize(9.5).text(formatVnd(subtotalVnd), left + colSttW + colDescW + colUnitW + colQtyW, rowY + 14, { width: colPriceW - 6, align: 'right' });
            doc.fillColor('#0f172a').font('SansBold').fontSize(9.5).text(formatVnd(input.amountVnd), left + colSttW + colDescW + colUnitW + colQtyW + colPriceW, rowY + 14, { width: colTotalW - 10, align: 'right' });

            // 4. TỔNG HỢP THANH TOÁN
            let sumY = rowY + rowH + 18;
            const sumLabelX = right - 270;
            const sumValX = right - 120;

            doc.fillColor('#475569').font('Sans').fontSize(9.5).text('Cộng tiền dịch vụ:', sumLabelX, sumY, { width: 150 });
            doc.fillColor('#0f172a').font('SansBold').fontSize(9.5).text(formatVnd(subtotalVnd), sumValX, sumY, { width: 120, align: 'right' });
            sumY += 18;

            if (hasDiscount) {
                doc.fillColor('#059669').font('Sans').fontSize(9.5).text(`Giảm giá (${discountLabel}):`, sumLabelX, sumY, { width: 155 });
                doc.fillColor('#059669').font('SansBold').fontSize(9.5).text(`-${formatVnd(discountVnd)}`, sumValX, sumY, { width: 120, align: 'right' });
                sumY += 18;
            }

            doc.fillColor('#475569').font('Sans').fontSize(9.5).text('Thuế suất GTGT (0%):', sumLabelX, sumY, { width: 150 });
            doc.fillColor('#0f172a').font('SansBold').fontSize(9.5).text('0 ₫', sumValX, sumY, { width: 120, align: 'right' });
            sumY += 14;

            doc.moveTo(sumLabelX, sumY).lineTo(right, sumY).lineWidth(1).strokeColor('#e2e8f0').stroke();
            sumY += 10;

            doc.fillColor('#0f172a').font('SansBold').fontSize(11).text('TỔNG TIỀN THANH TOÁN:', sumLabelX, sumY, { width: 155 });
            doc.fillColor('#2563eb').font('SansBold').fontSize(14).text(formatVnd(input.amountVnd), sumValX, sumY - 2, { width: 120, align: 'right' });

            // 5. CHỮ KÝ XÁC THỰC & GHI CHÚ HỢP LỆ
            const signY = sumY + 46;
            doc.moveTo(left, signY).lineTo(right, signY).dash(3, { space: 3 }).lineWidth(1).strokeColor('#cbd5e1').stroke();
            doc.undash();

            const noteY = signY + 18;
            doc.fillColor('#059669').font('SansBold').fontSize(9).text('HÓA ĐƠN ĐIỆN TỬ HỢP LỆ', left, noteY);
            doc.fillColor('#64748b').font('Sans').fontSize(8.5).text(
                `Hóa đơn được khởi tạo tự động dưới dạng điện tử từ hệ thống thanh toán LexiCore. Bạn có thể tra cứu và tải lại hóa đơn này bất cứ lúc nào trên website lexicore.site (Mục Gói Hội viên > Lịch sử giao dịch) với mã đơn #${input.orderCode}.`,
                left,
                noteY + 15,
                { width: 325, lineGap: 2.5 }
            );

            // Con dấu trạng thái
            const stampText = input.status === 'FAILED' ? 'FAILED' : input.status === 'PENDING' ? 'PENDING' : 'PAID';
            const stampX = right - 140;
            const stampY = noteY + 2;
            doc.roundedRect(stampX, stampY, 140, 44, 5).fillAndStroke('#ecfdf5', '#059669');
            doc.fillColor('#059669').font('SansBold').fontSize(14).text(stampText, stampX, stampY + 8, { width: 140, align: 'center' });
            doc.fillColor('#047857').font('SansBold').fontSize(7.5).text('LEXICORE PAYMENT SYSTEM', stampX, stampY + 27, { width: 140, align: 'center' });
            doc.fillColor('#94a3b8').font('Sans').fontSize(8).text('Ký số bởi: CÔNG TY CP CN LEXICORE', stampX - 10, stampY + 50, { width: 160, align: 'center' });

            // Chân trang
            doc.moveTo(left, 755).lineTo(right, 755).lineWidth(1).strokeColor('#f1f5f9').stroke();
            doc.fillColor('#94a3b8').font('Sans').fontSize(8.5).text(
                'Cảm ơn bạn đã tin tưởng và đồng hành cùng LexiCore trên hành trình chinh phục tiếng Anh!',
                left,
                766,
                { width: contentWidth, align: 'center' }
            );

            doc.end();
        } catch (err) {
            reject(err);
        }
    });
}
