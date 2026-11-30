// Template email liên quan đến thanh toán và gói hội viên (Phong cách Clean SaaS)
import { emailLayout } from './layout.template';

const clientUrl = process.env.CLIENT_URL || 'https://lexicore.site';

// Email xác nhận giao dịch thanh toán thành công (không đưa chi tiết tiền thật vào nội dung HTML, đính kèm PDF hóa đơn)
export const subscriptionSuccessTemplate = ({
    fullName,
    packageName,
    orderCode,
    paymentMethod = 'Chuyển khoản VietQR (SePay)',
    durationDays,
    expiresAt,
    isAutoRenew = false,
}: {
    fullName: string;
    packageName: string;
    orderCode: string;
    paymentMethod?: string;
    durationDays?: number;
    expiresAt?: string;
    isAutoRenew?: boolean;
}) => {
    const formattedExpiry = expiresAt
        ? new Date(expiresAt).toLocaleDateString('vi-VN', {
              day: '2-digit',
              month: '2-digit',
              year: 'numeric',
          })
        : null;

    const serviceDisplay = durationDays && durationDays > 0
        ? `${packageName} (${durationDays} ngày)`
        : packageName;

    const introText = isAutoRenew
        ? `Chào <strong>${fullName || 'bạn'}</strong>, hệ thống đã tự động gia hạn thành công dịch vụ <strong>${packageName}</strong> cho tài khoản của bạn.`
        : `Chào <strong>${fullName || 'bạn'}</strong>, giao dịch cho dịch vụ <strong>${packageName}</strong> của bạn đã được hệ thống xử lý và kích hoạt thành công.`;

    const bodyHtml = `
<h1 style="font-size: 22px; font-weight: 800; color: #0f172a; margin: 0 0 14px 0; letter-spacing: -0.5px;">
    Giao dịch thành công!
</h1>

<p style="color: #475569; font-size: 14px; margin: 0 0 20px 0; line-height: 1.6;">
    ${introText}
</p>

<!-- BẢNG TÓM TẮT GIAO DỊCH (Không chứa số tiền thật, chi tiết nằm trong file PDF đính kèm) -->
<table style="width: 100%; border-collapse: collapse; margin-bottom: 20px; font-size: 14px; background-color: #f8fafc; border-radius: 8px; overflow: hidden; border: 1px solid #e2e8f0;">
    <tr style="border-bottom: 1px solid #e2e8f0;">
        <td style="padding: 12px 16px; color: #64748b; font-weight: 500;">Mã giao dịch</td>
        <td style="padding: 12px 16px; font-weight: 700; text-align: right; font-family: monospace; color: #0f172a;">#${orderCode}</td>
    </tr>
    <tr style="border-bottom: 1px solid #e2e8f0;">
        <td style="padding: 12px 16px; color: #64748b; font-weight: 500;">Dịch vụ</td>
        <td style="padding: 12px 16px; font-weight: 700; text-align: right; color: #0f172a;">${serviceDisplay}</td>
    </tr>
    <tr${formattedExpiry ? ' style="border-bottom: 1px solid #e2e8f0;"' : ''}>
        <td style="padding: 12px 16px; color: #64748b; font-weight: 500;">Phương thức thanh toán</td>
        <td style="padding: 12px 16px; font-weight: 600; text-align: right; color: #0f172a;">${paymentMethod}</td>
    </tr>
    ${formattedExpiry ? `
    <tr>
        <td style="padding: 12px 16px; color: #64748b; font-weight: 500;">Hạn sử dụng đến</td>
        <td style="padding: 12px 16px; font-weight: 700; text-align: right; color: #059669;">${formattedExpiry}</td>
    </tr>
    ` : ''}
</table>

<div style="background-color: #eff6ff; border: 1px solid #bfdbfe; border-radius: 8px; padding: 14px 16px; margin-bottom: 22px; font-size: 13px; color: #1e3a8a; line-height: 1.6;">
    <strong>Hóa đơn điện tử (PDF):</strong> Chúng tôi đã đính kèm file hóa đơn chính thức <strong>Invoice_${orderCode}.pdf</strong> ngay trong email này để bạn xem đầy đủ thông tin thanh toán.<br/>
    Bạn cũng có thể truy cập website LexiCore tại mục <strong>Gói Hội viên &rarr; Lịch sử giao dịch</strong> bất cứ lúc nào để xem lại và tải về hóa đơn.
</div>

<div style="margin: 0 0 8px 0;">
    <a href="${clientUrl}" style="background-color: #4f46e5; color: #ffffff; text-decoration: none; padding: 12px 28px; border-radius: 8px; font-weight: 700; font-size: 14px; display: inline-block;">
        Mở LexiCore &amp; Xem Lịch sử giao dịch
    </a>
</div>
`;

    return emailLayout({
        title: `Xác nhận giao dịch thành công #${orderCode} - ${packageName}`,
        badgeText: 'Hóa đơn điện tử',
        badgeColor: '#ecfdf5',
        badgeTextColor: '#047857',
        bodyHtml,
    });
};

// Email nhắc gói hội viên sắp hết hạn (3 ngày trước)
export const subscriptionExpiryTemplate = ({
    fullName,
    packageName,
    expiresAt,
}: {
    fullName: string;
    packageName: string;
    expiresAt: string;
}) => {
    const formattedDate = new Date(expiresAt).toLocaleDateString('vi-VN');

    const bodyHtml = `
<h1 style="font-size: 22px; font-weight: 800; color: #0f172a; margin: 0 0 14px 0; letter-spacing: -0.5px;">
    Gói hội viên sắp hết hạn
</h1>

<p style="color: #475569; font-size: 14px; margin: 0 0 16px 0; line-height: 1.6;">
    Chào <strong>${fullName || 'bạn'}</strong>, gói hội viên <strong>${packageName}</strong> của bạn tại LexiCore sẽ hết hạn vào ngày <strong>${formattedDate}</strong> (còn 3 ngày nữa).
</p>

<p style="color: #475569; line-height: 1.6; font-size: 14px; margin: 0 0 24px 0;">
    Để không bị gián đoạn các đặc quyền học tập không giới hạn, bạn có thể chủ động gia hạn gói bất cứ lúc nào.
</p>

<div style="margin: 0 0 8px 0;">
    <a href="${clientUrl}" style="background-color: #4f46e5; color: #ffffff; text-decoration: none; padding: 12px 28px; border-radius: 8px; font-weight: 700; font-size: 14px; display: inline-block;">
        Gia hạn gói hội viên ngay
    </a>
</div>
`;

    return emailLayout({
        title: `Gói hội viên ${packageName} của bạn sắp hết hạn`,
        badgeText: 'Nhắc nhở',
        badgeColor: '#fffbeb',
        badgeTextColor: '#b45309',
        bodyHtml,
    });
};

// Email cảnh báo tự động gia hạn thất bại do số dư ví không đủ
export const autoRenewFailedTemplate = ({
    fullName,
    packageName,
    priceVnd,
    walletBalance,
}: {
    fullName: string;
    packageName: string;
    priceVnd: number;
    walletBalance: number;
}) => {
    const priceFormatted = `${priceVnd.toLocaleString('vi-VN')} ₫`;
    const balanceFormatted = `${walletBalance.toLocaleString('vi-VN')} ₫`;

    const bodyHtml = `
<h1 style="font-size: 22px; font-weight: 800; color: #991b1b; margin: 0 0 14px 0; letter-spacing: -0.5px;">
    Gia hạn tự động không thành công
</h1>

<p style="color: #475569; line-height: 1.6; font-size: 14px; margin: 0 0 12px 0;">Chào <strong>${fullName || 'bạn'}</strong>,</p>

<p style="color: #475569; line-height: 1.6; font-size: 14px; margin: 0 0 16px 0;">
    Hệ thống đã cố gắng thực hiện tự động gia hạn gói <strong>${packageName}</strong> với mức phí <strong>${priceFormatted}</strong>, tuy nhiên số dư Ví LexiCore hiện tại của bạn (<strong>${balanceFormatted}</strong>) không đủ để thanh toán.
</p>

<div style="background-color: #fef2f2; border: 1px solid #fee2e2; border-radius: 8px; padding: 14px 16px; margin-bottom: 24px; font-size: 13px; color: #991b1b; line-height: 1.5;">
    Hệ thống đã tự động tắt tính năng tự động gia hạn trên tài khoản của bạn để tránh phát sinh lỗi lặp lại. Gói cước sẽ chuyển về hạng Miễn phí (Free) khi đến hạn.
</div>

<div style="margin: 0 0 8px 0;">
    <a href="${clientUrl}" style="background-color: #059669; color: #ffffff; text-decoration: none; padding: 12px 28px; border-radius: 8px; font-weight: 700; font-size: 14px; display: inline-block;">
        Nạp tiền Ví LexiCore ngay
    </a>
</div>
`;

    return emailLayout({
        title: `Tự động gia hạn gói ${packageName} thất bại`,
        badgeText: 'Cảnh báo',
        badgeColor: '#fef2f2',
        badgeTextColor: '#dc2626',
        bodyHtml,
    });
};
