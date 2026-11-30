import { useState, useEffect, useCallback } from "react";
import { toast } from "sonner";
import {
  ReceiptText,
  Search,
  RefreshCw,
  Download,
  FileText,
  CheckCircle2,
  Clock,
  XCircle,
  Wallet,
  Crown,
  Loader2,
  Banknote,
  ShieldCheck,
  Ban,
  CircleDollarSign,
  Gem,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";
import { Input } from "../ui/input";
import { SegmentedTabBar } from "../ui/segmented-tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../ui/dialog";
import { downloadInvoiceWithFallback, formatVND } from "../../utils/invoiceGenerator";

interface FinanceOrder {
  id: string;
  order_number?: number;
  payment_reference: string | null;
  user_id: string;
  customer_name: string;
  customer_email: string;
  package_id: string;
  package_name: string;
  package_type?: string | null;
  tier?: string | null;
  amount_vnd: number;
  original_amount_vnd?: number | null;
  discount_vnd?: number;
  voucher_name?: string | null;
  voucher_percent?: number | null;
  is_auto_renew?: boolean;
  gateway: "SEPAY" | "WALLET" | "MOCK";
  status: "PENDING" | "SUCCESS" | "FAILED" | "CANCELLED" | "REFUNDED";
  gateway_txn_id: string | null;
  created_at: string;
  updated_at: string;
}

interface FinanceSummary {
  totalSuccessVnd: number;
  successCount: number;
  pendingCount: number;
  failedOrCancelledCount: number;
  sepaySuccessVnd: number;
  walletSuccessVnd: number;
  totalWalletVndHeld: number;
}

interface InvoiceDetail {
  invoiceNumber: string;
  orderId: string;
  orderNumber?: number;
  orderCode: string;
  date: string;
  updatedAt?: string;
  amountVnd: number;
  originalAmountVnd?: number;
  discountVnd?: number;
  voucherName?: string | null;
  voucherPercent?: number | null;
  voucherLabel?: string | null;
  isAutoRenew?: boolean;
  status: string;
  rawStatus?: string;
  gateway?: string;
  gatewayTxnId?: string | null;
  paymentMethod: string;
  seller: {
    companyName: string;
    taxCode: string;
    address: string;
    email: string;
    hotline: string;
    website: string;
  };
  customer: {
    name: string;
    email: string;
  };
  item: {
    name: string;
    quantity: number;
    unitPriceVnd: number;
    discountVnd?: number;
    totalVnd: number;
  };
}

interface FinanceSubscription {
  id: string;
  user_id: string;
  full_name: string;
  email: string;
  package_id: string;
  package_name: string | null;
  tier: "TRIAL" | "STARTER" | "PRO" | "ELITE";
  duration_days: number;
  started_at: string;
  expires_at: string;
  auto_renew: number | boolean;
  email_reminder: number | boolean;
  status: "ACTIVE" | "EXPIRED" | "CANCELLED";
}

interface FinanceWalletRow {
  user_id: string;
  full_name: string;
  email: string;
  vnd_balance: number;
  coin_balance: number;
  diamond_balance: number;
  paid_orders_count: number;
  last_paid_at: string | null;
}

function OrderStatusBadge({ status }: { status: string }) {
  const s = status.toUpperCase();
  if (s === "SUCCESS" || s === "PAID") {
    return (
      <Badge variant="outline" className="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 gap-1">
        <CheckCircle2 className="w-3 h-3" /> Thành công
      </Badge>
    );
  }
  if (s === "PENDING") {
    return (
      <Badge variant="outline" className="bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/35 gap-1">
        <Clock className="w-3 h-3" /> Chờ thanh toán
      </Badge>
    );
  }
  if (s === "CANCELLED") {
    return (
      <Badge variant="outline" className="bg-muted text-muted-foreground border-border gap-1">
        <Ban className="w-3 h-3" /> Đã hủy
      </Badge>
    );
  }
  if (s === "REFUNDED") {
    return (
      <Badge variant="outline" className="bg-sky-500/10 text-sky-600 border-sky-500/30 gap-1">
        Hoàn tiền
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className="bg-rose-500/10 text-rose-600 border-rose-500/30 gap-1">
      <XCircle className="w-3 h-3" /> Thất bại
    </Badge>
  );
}

function TierBadge({ tier }: { tier: string }) {
  switch (tier) {
    case "ELITE":
      return <Badge variant="outline" className="bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/35 font-bold">ELITE</Badge>;
    case "PRO":
      return <Badge variant="outline" className="bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/30 font-bold">PRO</Badge>;
    case "STARTER":
      return <Badge variant="outline" className="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 font-bold">STARTER</Badge>;
    default:
      return <Badge variant="outline" className="bg-muted text-muted-foreground border-border">TRIAL</Badge>;
  }
}

const FINANCE_PAGE_SIZE = 15;

interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

function FinancePaginationBar({
  pagination,
  onPageChange,
}: {
  pagination: PaginationMeta;
  onPageChange: (nextPage: number) => void;
}) {
  const { page, total, totalPages } = pagination;
  if (total === 0) return null;

  // Build compact page button list (1 ... p-1 p p+1 ... N)
  const pages: Array<number | "ellipsis"> = [];
  if (totalPages <= 7) {
    for (let i = 1; i <= totalPages; i++) pages.push(i);
  } else {
    pages.push(1);
    if (page > 3) pages.push("ellipsis");
    const from = Math.max(2, page - 1);
    const to = Math.min(totalPages - 1, page + 1);
    for (let i = from; i <= to; i++) pages.push(i);
    if (page < totalPages - 2) pages.push("ellipsis");
    pages.push(totalPages);
  }

  return (
    <div className="px-4 py-3 border-t bg-muted/10 flex flex-wrap items-center justify-between gap-3 text-xs">
      <div className="text-muted-foreground tabular-nums">
        Tổng <span className="font-semibold text-foreground">{total.toLocaleString("vi-VN")}</span> kết quả
        {" "}({`Trang ${page}/${totalPages}`})
      </div>

      <div className="flex items-center gap-1">
        <Button
          variant="outline"
          size="sm"
          className="h-8 px-2.5 text-xs"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          <ChevronLeft className="w-3.5 h-3.5 mr-0.5" /> Trước
        </Button>

        {pages.map((p, idx) =>
          p === "ellipsis" ? (
            <span key={`e-${idx}`} className="px-1.5 text-muted-foreground select-none">
              ...
            </span>
          ) : (
            <Button
              key={p}
              variant={p === page ? "default" : "outline"}
              size="sm"
              className="h-8 min-w-8 px-2 text-xs tabular-nums"
              onClick={() => onPageChange(p)}
            >
              {p}
            </Button>
          )
        )}

        <Button
          variant="outline"
          size="sm"
          className="h-8 px-2.5 text-xs"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
        >
          Sau <ChevronRight className="w-3.5 h-3.5 ml-0.5" />
        </Button>
      </div>
    </div>
  );
}

function GatewayLabel({ gateway }: { gateway: string }) {
  if (gateway === "WALLET") return <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">Ví LexiCore</span>;
  if (gateway === "MOCK") return <span className="text-xs font-medium text-muted-foreground">Mock Test</span>;
  return <span className="text-xs font-medium text-sky-600 dark:text-sky-400">SePay VietQR</span>;
}

export function AdminFinanceView() {
  const [activeTab, setActiveTab] = useState<"orders" | "subscriptions" | "wallets">("orders");

  // Orders & Summary
  const [orders, setOrders] = useState<FinanceOrder[]>([]);
  const [summary, setSummary] = useState<FinanceSummary>({
    totalSuccessVnd: 0,
    successCount: 0,
    pendingCount: 0,
    failedOrCancelledCount: 0,
    sepaySuccessVnd: 0,
    walletSuccessVnd: 0,
    totalWalletVndHeld: 0,
  });
  const [loadingOrders, setLoadingOrders] = useState(true);
  const [orderSearch, setOrderSearch] = useState("");
  const [orderStatusFilter, setOrderStatusFilter] = useState("ALL");
  const [orderGatewayFilter, setOrderGatewayFilter] = useState("ALL");
  const [orderPage, setOrderPage] = useState(1);
  const [orderPagination, setOrderPagination] = useState<PaginationMeta>({
    page: 1,
    pageSize: FINANCE_PAGE_SIZE,
    total: 0,
    totalPages: 1,
  });

  // Subscriptions
  const [subscriptions, setSubscriptions] = useState<FinanceSubscription[]>([]);
  const [loadingSubs, setLoadingSubs] = useState(false);
  const [subSearch, setSubSearch] = useState("");
  const [subStatusFilter, setSubStatusFilter] = useState("ALL");
  const [subTierFilter, setSubTierFilter] = useState("ALL");
  const [subPage, setSubPage] = useState(1);
  const [subPagination, setSubPagination] = useState<PaginationMeta>({
    page: 1,
    pageSize: FINANCE_PAGE_SIZE,
    total: 0,
    totalPages: 1,
  });

  // Wallets VNĐ
  const [wallets, setWallets] = useState<FinanceWalletRow[]>([]);
  const [loadingWallets, setLoadingWallets] = useState(false);
  const [walletSearch, setWalletSearch] = useState("");
  const [walletPage, setWalletPage] = useState(1);
  const [walletPagination, setWalletPagination] = useState<PaginationMeta>({
    page: 1,
    pageSize: FINANCE_PAGE_SIZE,
    total: 0,
    totalPages: 1,
  });

  // Invoice Modal State (GET /api/payment/invoice/:orderId)
  const [invoiceModalOpen, setInvoiceModalOpen] = useState(false);
  const [loadingInvoice, setLoadingInvoice] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState<InvoiceDetail | null>(null);
  const [exportingPdf, setExportingPdf] = useState(false);

  // Manual Approve / Cancel Pending Confirm Dialog
  const [confirmAction, setConfirmAction] = useState<{
    type: "approve" | "cancel";
    orderId: string;
    orderCode: string;
    amountVnd: number;
    customerName: string;
  } | null>(null);
  const [approveNote, setApproveNote] = useState("");
  const [actionBusy, setActionBusy] = useState(false);

  const fetchOrders = useCallback(async () => {
    setLoadingOrders(true);
    try {
      const qs = new URLSearchParams({
        page: String(orderPage),
        pageSize: String(FINANCE_PAGE_SIZE),
      });
      if (orderSearch.trim()) qs.set("search", orderSearch.trim());
      if (orderStatusFilter !== "ALL") qs.set("status", orderStatusFilter);
      if (orderGatewayFilter !== "ALL") qs.set("gateway", orderGatewayFilter);

      const res = await fetch(`/api/admin/finance/orders?${qs.toString()}`, {
        credentials: "include",
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setOrders(Array.isArray(data.data) ? data.data : []);
        if (data.pagination) setOrderPagination(data.pagination);
        if (data.summary) setSummary(data.summary);
      } else {
        toast.error(data.message || "Không thể tải danh sách giao dịch.");
      }
    } catch {
      toast.error("Lỗi kết nối khi tải giao dịch.");
    } finally {
      setLoadingOrders(false);
    }
  }, [orderSearch, orderStatusFilter, orderGatewayFilter, orderPage]);

  const fetchSubscriptions = useCallback(async () => {
    setLoadingSubs(true);
    try {
      const qs = new URLSearchParams({
        page: String(subPage),
        pageSize: String(FINANCE_PAGE_SIZE),
      });
      if (subSearch.trim()) qs.set("search", subSearch.trim());
      if (subStatusFilter !== "ALL") qs.set("status", subStatusFilter);
      if (subTierFilter !== "ALL") qs.set("tier", subTierFilter);

      const res = await fetch(`/api/admin/finance/subscriptions?${qs.toString()}`, {
        credentials: "include",
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setSubscriptions(Array.isArray(data.data) ? data.data : []);
        if (data.pagination) setSubPagination(data.pagination);
      }
    } catch {
      toast.error("Không thể tải danh sách hội viên.");
    } finally {
      setLoadingSubs(false);
    }
  }, [subSearch, subStatusFilter, subTierFilter, subPage]);

  const fetchWallets = useCallback(async () => {
    setLoadingWallets(true);
    try {
      const qs = new URLSearchParams({
        page: String(walletPage),
        pageSize: String(FINANCE_PAGE_SIZE),
      });
      if (walletSearch.trim()) qs.set("search", walletSearch.trim());

      const res = await fetch(`/api/admin/finance/wallets?${qs.toString()}`, {
        credentials: "include",
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setWallets(Array.isArray(data.data) ? data.data : []);
        if (data.pagination) setWalletPagination(data.pagination);
      }
    } catch {
      toast.error("Không thể tải danh sách số dư ví VNĐ.");
    } finally {
      setLoadingWallets(false);
    }
  }, [walletSearch, walletPage]);

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  useEffect(() => {
    if (activeTab === "subscriptions") fetchSubscriptions();
    if (activeTab === "wallets") fetchWallets();
  }, [activeTab, fetchSubscriptions, fetchWallets]);

  const openInvoiceDetail = async (orderIdOrRef: string) => {
    setInvoiceModalOpen(true);
    setLoadingInvoice(true);
    setSelectedInvoice(null);
    try {
      const res = await fetch(`/api/payment/invoice/${encodeURIComponent(orderIdOrRef)}`, {
        credentials: "include",
      });
      const data = await res.json();
      if (res.ok && data.success && data.data) {
        setSelectedInvoice(data.data);
      } else {
        toast.error(data.message || "Không tìm thấy chi tiết hóa đơn.");
        setInvoiceModalOpen(false);
      }
    } catch {
      toast.error("Không thể tải chi tiết hóa đơn.");
      setInvoiceModalOpen(false);
    } finally {
      setLoadingInvoice(false);
    }
  };

  const handleDownloadInvoicePdf = async () => {
    if (!selectedInvoice || exportingPdf) return;
    setExportingPdf(true);
    try {
      const rawSt = String(selectedInvoice.rawStatus || selectedInvoice.status || "PENDING").toUpperCase();
      const mappedStatus: "SUCCESS" | "PENDING" | "FAILED" | "CANCELLED" =
        rawSt === "PAID" || rawSt === "SUCCESS"
          ? "SUCCESS"
          : rawSt === "PENDING"
            ? "PENDING"
            : rawSt === "CANCELLED"
              ? "CANCELLED"
              : "FAILED";

      await downloadInvoiceWithFallback(
        {
          id: selectedInvoice.orderCode,
          date: selectedInvoice.date,
          description: selectedInvoice.item.name,
          amountVnd: selectedInvoice.amountVnd,
          status: mappedStatus,
          paymentMethod: selectedInvoice.paymentMethod,
          originalAmountVnd: selectedInvoice.originalAmountVnd,
          discountVnd: selectedInvoice.discountVnd,
          voucherLabel: selectedInvoice.voucherLabel,
        },
        selectedInvoice.customer
      );
    } finally {
      setExportingPdf(false);
    }
  };

  const handleExecuteConfirmAction = async () => {
    if (!confirmAction || actionBusy) return;
    setActionBusy(true);
    try {
      const endpoint =
        confirmAction.type === "approve"
          ? `/api/admin/finance/orders/${confirmAction.orderId}/approve`
          : `/api/admin/finance/orders/${confirmAction.orderId}/cancel`;

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: confirmAction.type === "approve" ? JSON.stringify({ note: approveNote }) : undefined,
      });
      const data = await res.json();

      if (res.ok && data.success) {
        toast.success(data.message || "Xử lý đơn hàng thành công!");
        const targetOrderId = confirmAction.orderId;
        setConfirmAction(null);
        setApproveNote("");
        await fetchOrders();
        if (invoiceModalOpen && selectedInvoice?.orderId === targetOrderId) {
          await openInvoiceDetail(targetOrderId);
        }
      } else {
        toast.error(data.message || "Không thể xử lý đơn hàng.");
      }
    } catch {
      toast.error("Lỗi kết nối máy chủ.");
    } finally {
      setActionBusy(false);
    }
  };

  const [exportingCsv, setExportingCsv] = useState(false);
  const hasOrderFilters = Boolean(
    orderSearch.trim() || orderStatusFilter !== "ALL" || orderGatewayFilter !== "ALL"
  );

  const handleExportOrdersCsv = async () => {
    if (exportingCsv) return;
    setExportingCsv(true);
    try {
      const qs = new URLSearchParams({ limit: "10000" });
      if (orderSearch.trim()) qs.set("search", orderSearch.trim());
      if (orderStatusFilter !== "ALL") qs.set("status", orderStatusFilter);
      if (orderGatewayFilter !== "ALL") qs.set("gateway", orderGatewayFilter);

      const res = await fetch(`/api/admin/finance/orders?${qs.toString()}`, {
        credentials: "include",
      });
      const json = await res.json();
      const exportRows: FinanceOrder[] = res.ok && json.success && Array.isArray(json.data)
        ? json.data
        : orders;

      if (exportRows.length === 0) {
        toast.info("Không có đơn hàng nào để xuất CSV.");
        return;
      }

      const headers = [
        "Mã đơn",
        "UUID Đơn",
        "Học viên",
        "Email",
        "Dịch vụ",
        "Giá gốc (VND)",
        "Giảm giá Voucher (VND)",
        "Số tiền thực thu (VND)",
        "Ghi chú ưu đãi",
        "Cổng thanh toán",
        "Mã GD cổng",
        "Trạng thái",
        "Ngày tạo",
      ];
      const escapeCell = (val: unknown) => `"${String(val ?? "").replace(/"/g, '""')}"`;
      const rows = exportRows.map((o) => {
        const hasVoucher = Number(o.discount_vnd || 0) > 0;
        const originalVnd = hasVoucher
          ? (o.original_amount_vnd ?? (Number(o.amount_vnd || 0) + Number(o.discount_vnd || 0)))
          : o.amount_vnd;
        const promoNote = [
          o.is_auto_renew ? "Auto-Renew" : "",
          hasVoucher ? `${o.voucher_name || "Voucher"} (-${o.voucher_percent || 0}%)` : "",
        ]
          .filter(Boolean)
          .join(" | ");
        return [
          o.payment_reference || `LC${o.id.slice(0, 6).toUpperCase()}`,
          o.id,
          o.customer_name,
          o.customer_email,
          o.package_name,
          originalVnd,
          Number(o.discount_vnd || 0),
          o.amount_vnd,
          promoNote,
          o.gateway,
          o.gateway_txn_id || "",
          o.status,
          new Date(o.created_at).toLocaleString("vi-VN"),
        ];
      });

      const csvContent =
        "\uFEFF" +
        [headers.map(escapeCell).join(","), ...rows.map((r) => r.map(escapeCell).join(","))].join("\n");
      const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `LexiCore_Finance_Orders_${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success(`Đã xuất ${exportRows.length} đơn hàng ra file CSV!`);
    } catch {
      toast.error("Không thể xuất file CSV.");
    } finally {
      setExportingCsv(false);
    }
  };

  const handleRefreshCurrent = () => {
    if (activeTab === "orders") fetchOrders();
    else if (activeTab === "subscriptions") fetchSubscriptions();
    else fetchWallets();
  };

  return (
    <div className="p-8 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="p-6 rounded-2xl border bg-card shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight flex items-center gap-2.5">
            <ReceiptText className="w-7 h-7 text-primary shrink-0" />
            Finance & Billing
          </h1>
          <p className="text-muted-foreground mt-1">
            Tra cứu đơn thanh toán VNĐ, mở hóa đơn điện tử, đối soát SePay và theo dõi số dư ví hội viên.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Button variant="outline" size="sm" onClick={handleRefreshCurrent} className="gap-1.5">
            <RefreshCw className="w-4 h-4" /> Làm mới
          </Button>
          {activeTab === "orders" && (
            <Button size="sm" onClick={handleExportOrdersCsv} disabled={exportingCsv} className="gap-1.5">
              {exportingCsv ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
              {hasOrderFilters ? "Xuất CSV theo lọc" : "Xuất toàn bộ CSV"}
            </Button>
          )}
        </div>
      </div>

      {/* 4 Quick Operational KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border bg-card p-5 shadow-xs space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground uppercase tracking-wider">
            <span>Tổng thu thành công</span>
            <Banknote className="w-4 h-4 text-emerald-500" />
          </div>
          <p className="text-2xl font-bold text-foreground tabular-nums">
            {formatVND(summary.totalSuccessVnd)}
          </p>
          <p className="text-xs text-muted-foreground tabular-nums">
            {summary.successCount.toLocaleString("vi-VN")} đơn đã thanh toán
          </p>
        </div>

        <div
          onClick={() => {
            setActiveTab("orders");
            setOrderPage(1);
            setOrderStatusFilter((prev) => (prev === "PENDING" ? "ALL" : "PENDING"));
          }}
          className={`rounded-2xl border p-5 shadow-xs space-y-2 cursor-pointer transition-all hover:shadow-md ${summary.pendingCount > 0
            ? "bg-amber-500/[0.06] border-amber-500/35"
            : "bg-card"
            }`}
          title="Nhấn để lọc nhanh các đơn đang chờ thanh toán"
        >
          <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground uppercase tracking-wider">
            <span>Đơn chờ đối soát</span>
            <Clock className={`w-4 h-4 ${summary.pendingCount > 0 ? "text-amber-500" : "text-muted-foreground"}`} />
          </div>
          <p className="text-2xl font-bold text-foreground tabular-nums">
            {summary.pendingCount.toLocaleString("vi-VN")} đơn
          </p>
          <p className="text-xs text-muted-foreground inline-flex items-center gap-1">
            {orderStatusFilter === "PENDING" ? "Đang lọc đơn chờ (nhấn để bỏ lọc)" : "Nhấn để kiểm tra các đơn PENDING"}
            <ArrowUpRight className="w-3 h-3" />
          </p>
        </div>

        <div className="rounded-2xl border bg-card p-5 shadow-xs space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground uppercase tracking-wider">
            <span>Phân bổ cổng thanh toán</span>
            <ReceiptText className="w-4 h-4 text-sky-500" />
          </div>
          <p className="text-base font-bold text-sky-600 dark:text-sky-400 tabular-nums">
            SePay: {formatVND(summary.sepaySuccessVnd)}
          </p>
          <p className="text-xs text-muted-foreground tabular-nums">
            Ví LexiCore: {formatVND(summary.walletSuccessVnd)}
          </p>
        </div>

        <div className="rounded-2xl border bg-card p-5 shadow-xs space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground uppercase tracking-wider">
            <span>Số dư Ví VNĐ giữ hộ</span>
            <Wallet className="w-4 h-4 text-primary" />
          </div>
          <p className="text-2xl font-bold text-foreground tabular-nums">
            {formatVND(summary.totalWalletVndHeld)}
          </p>
          <p className="text-xs text-muted-foreground">
            Tổng VNĐ hiện có trong ví học viên
          </p>
        </div>
      </div>

      {/* Main Segmented Tabs */}
      <SegmentedTabBar
        layoutId="admin-finance-main-tabs"
        value={activeTab}
        onChange={(v) => setActiveTab(v as "orders" | "subscriptions" | "wallets")}
        tabs={[
          { value: "orders", label: "Đơn hàng & Hóa đơn", icon: ReceiptText, badge: orderPagination.total },
          { value: "subscriptions", label: "Hội viên hiệu lực", icon: Crown },
          { value: "wallets", label: "Số dư Ví VNĐ", icon: Wallet },
        ]}
      />

      {/* ── TAB 1: ORDERS & INVOICES ── */}
      {activeTab === "orders" && (
        <div className="bg-card border rounded-2xl shadow-sm overflow-hidden">
          <div className="p-4 border-b bg-muted/15 flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[240px]">
              <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={orderSearch}
                onChange={(e) => {
                  setOrderPage(1);
                  setOrderSearch(e.target.value);
                }}
                placeholder="Tìm mã đơn LC..., mã GD SePay, tên hoặc email học viên..."
                className="pl-9 bg-background"
              />
            </div>

            <select
              className="h-9 px-3 rounded-md border bg-background text-sm font-medium outline-none"
              value={orderStatusFilter}
              onChange={(e) => {
                setOrderPage(1);
                setOrderStatusFilter(e.target.value);
              }}
            >
              <option value="ALL">Tất cả trạng thái</option>
              <option value="SUCCESS">Thành công (SUCCESS)</option>
              <option value="PENDING">Chờ thanh toán (PENDING)</option>
              <option value="CANCELLED">Đã hủy (CANCELLED)</option>
              <option value="FAILED">Thất bại (FAILED)</option>
              <option value="REFUNDED">Hoàn tiền (REFUNDED)</option>
            </select>

            <select
              className="h-9 px-3 rounded-md border bg-background text-sm font-medium outline-none"
              value={orderGatewayFilter}
              onChange={(e) => {
                setOrderPage(1);
                setOrderGatewayFilter(e.target.value);
              }}
            >
              <option value="ALL">Tất cả cổng TT</option>
              <option value="SEPAY">SePay VietQR</option>
              <option value="WALLET">Ví LexiCore</option>
              <option value="MOCK">Mock Test</option>
            </select>
          </div>

          {loadingOrders ? (
            <div className="py-16 flex items-center justify-center text-muted-foreground gap-2">
              <Loader2 className="w-5 h-5 animate-spin" />
              <span>Đang tải danh sách đơn hàng...</span>
            </div>
          ) : orders.length === 0 ? (
            <div className="py-16 text-center text-muted-foreground">
              <ReceiptText className="w-10 h-10 mx-auto mb-2.5 opacity-25" />
              <p>Không tìm thấy đơn thanh toán nào khớp bộ lọc.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="pl-6">Mã đơn</TableHead>
                    <TableHead>Học viên</TableHead>
                    <TableHead>Gói / Dịch vụ</TableHead>
                    <TableHead>Số tiền</TableHead>
                    <TableHead>Cổng TT</TableHead>
                    <TableHead>Trạng thái</TableHead>
                    <TableHead>Thời gian</TableHead>
                    <TableHead className="text-right pr-6">Hóa đơn</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {orders.map((order) => {
                    const displayCode = order.payment_reference || `LC${order.id.slice(0, 6).toUpperCase()}`;
                    return (
                      <TableRow
                        key={order.id}
                        className="cursor-pointer hover:bg-muted/50 transition-colors"
                        onClick={() => openInvoiceDetail(order.id)}
                      >
                        <TableCell className="pl-6 py-3.5">
                          <div className="font-mono font-bold text-sm text-primary">{displayCode}</div>
                          {order.order_number && (
                            <div className="text-[11px] text-muted-foreground tabular-nums">
                              Đơn #{order.order_number}
                            </div>
                          )}
                        </TableCell>

                        <TableCell className="py-3.5">
                          <div className="font-semibold text-sm text-foreground">{order.customer_name}</div>
                          <div className="text-xs text-muted-foreground">{order.customer_email}</div>
                        </TableCell>

                        <TableCell className="py-3.5">
                          <div className="font-medium text-sm text-foreground">{order.package_name}</div>
                          {order.gateway_txn_id && (
                            <div className="text-[11px] text-muted-foreground font-mono truncate max-w-[180px]" title={order.gateway_txn_id}>
                              Ref: {order.gateway_txn_id}
                            </div>
                          )}
                        </TableCell>

                        <TableCell className="py-3.5 font-bold text-sm tabular-nums text-foreground">
                          <div>{formatVND(Number(order.amount_vnd || 0))}</div>
                          {Number(order.discount_vnd || 0) > 0 && (
                            <div className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                              Gốc {formatVND(Number(order.original_amount_vnd ?? (Number(order.amount_vnd || 0) + Number(order.discount_vnd || 0))))} (-{order.voucher_percent || 0}%)
                            </div>
                          )}
                        </TableCell>

                        <TableCell className="py-3.5">
                          <GatewayLabel gateway={order.gateway} />
                        </TableCell>

                        <TableCell className="py-3.5">
                          <OrderStatusBadge status={order.status} />
                        </TableCell>

                        <TableCell className="py-3.5 text-xs text-muted-foreground whitespace-nowrap tabular-nums">
                          {new Date(order.created_at).toLocaleString("vi-VN")}
                        </TableCell>

                        <TableCell className="text-right pr-6 py-3.5" onClick={(e) => e.stopPropagation()}>
                          <Button
                            variant="secondary"
                            size="sm"
                            className="h-8 text-xs gap-1.5"
                            onClick={() => openInvoiceDetail(order.id)}
                          >
                            <FileText className="w-3.5 h-3.5" /> Chi tiết
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
          <FinancePaginationBar
            pagination={orderPagination}
            onPageChange={setOrderPage}
          />
        </div>
      )}

      {/* ── TAB 2: ACTIVE / HISTORICAL SUBSCRIPTIONS ── */}
      {activeTab === "subscriptions" && (
        <div className="bg-card border rounded-2xl shadow-sm overflow-hidden">
          <div className="p-4 border-b bg-muted/15 flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[240px]">
              <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={subSearch}
                onChange={(e) => {
                  setSubPage(1);
                  setSubSearch(e.target.value);
                }}
                placeholder="Tìm tên, email học viên hoặc tên gói hội viên..."
                className="pl-9 bg-background"
              />
            </div>

            <select
              className="h-9 px-3 rounded-md border bg-background text-sm font-medium outline-none"
              value={subTierFilter}
              onChange={(e) => {
                setSubPage(1);
                setSubTierFilter(e.target.value);
              }}
            >
              <option value="ALL">Tất cả hạng</option>
              <option value="ELITE">ELITE</option>
              <option value="PRO">PRO</option>
              <option value="STARTER">STARTER</option>
              <option value="TRIAL">TRIAL</option>
            </select>

            <select
              className="h-9 px-3 rounded-md border bg-background text-sm font-medium outline-none"
              value={subStatusFilter}
              onChange={(e) => {
                setSubPage(1);
                setSubStatusFilter(e.target.value);
              }}
            >
              <option value="ALL">Tất cả trạng thái</option>
              <option value="ACTIVE">Đang hiệu lực (ACTIVE)</option>
              <option value="EXPIRED">Hết hạn (EXPIRED)</option>
              <option value="CANCELLED">Đã hủy (CANCELLED)</option>
            </select>
          </div>

          {loadingSubs ? (
            <div className="py-16 flex items-center justify-center text-muted-foreground gap-2">
              <Loader2 className="w-5 h-5 animate-spin" />
              <span>Đang tải danh sách hội viên...</span>
            </div>
          ) : subscriptions.length === 0 ? (
            <div className="py-16 text-center text-muted-foreground">
              <Crown className="w-10 h-10 mx-auto mb-2.5 opacity-25" />
              <p>Chưa có dữ liệu hội viên phù hợp.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="pl-6">Học viên</TableHead>
                    <TableHead>Hạng</TableHead>
                    <TableHead>Tên gói</TableHead>
                    <TableHead>Ngày bắt đầu</TableHead>
                    <TableHead>Ngày hết hạn</TableHead>
                    <TableHead>Gia hạn tự động</TableHead>
                    <TableHead className="pr-6 text-right">Trạng thái</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {subscriptions.map((sub) => {
                    const expMs = new Date(sub.expires_at).getTime();
                    const daysLeft = Math.ceil((expMs - Date.now()) / 86400000);
                    return (
                      <TableRow key={sub.id} className="hover:bg-muted/40">
                        <TableCell className="pl-6 py-3.5">
                          <div className="font-semibold text-sm text-foreground">{sub.full_name}</div>
                          <div className="text-xs text-muted-foreground">{sub.email}</div>
                        </TableCell>
                        <TableCell className="py-3.5">
                          <TierBadge tier={sub.tier} />
                        </TableCell>
                        <TableCell className="py-3.5 text-sm font-medium">
                          {sub.package_name || `Gói ${sub.tier}`}
                        </TableCell>
                        <TableCell className="py-3.5 text-xs text-muted-foreground tabular-nums">
                          {new Date(sub.started_at).toLocaleDateString("vi-VN")}
                        </TableCell>
                        <TableCell className="py-3.5 text-xs tabular-nums">
                          <div className="font-semibold text-foreground">
                            {new Date(sub.expires_at).toLocaleDateString("vi-VN")}
                          </div>
                          {sub.status === "ACTIVE" && (
                            <div className={`text-[11px] ${daysLeft <= 5 ? "text-amber-600 font-semibold" : "text-muted-foreground"}`}>
                              {daysLeft > 0 ? `Còn ${daysLeft} ngày` : "Sắp hết hạn"}
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="py-3.5">
                          {sub.auto_renew ? (
                            <Badge variant="outline" className="bg-emerald-500/10 text-emerald-600 border-emerald-500/30">Đang bật</Badge>
                          ) : (
                            <Badge variant="outline" className="text-muted-foreground border-border">Tắt</Badge>
                          )}
                        </TableCell>
                        <TableCell className="py-3.5 pr-6 text-right">
                          {sub.status === "ACTIVE" ? (
                            <Badge variant="outline" className="bg-emerald-500/10 text-emerald-600 border-emerald-500/30">Đang hiệu lực</Badge>
                          ) : sub.status === "EXPIRED" ? (
                            <Badge variant="outline" className="bg-muted text-muted-foreground border-border">Hết hạn</Badge>
                          ) : (
                            <Badge variant="outline" className="bg-rose-500/10 text-rose-600 border-rose-500/30">Đã hủy</Badge>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
          <FinancePaginationBar
            pagination={subPagination}
            onPageChange={setSubPage}
          />
        </div>
      )}

      {/* ── TAB 3: WALLETS VND HELD ── */}
      {activeTab === "wallets" && (
        <div className="bg-card border rounded-2xl shadow-sm overflow-hidden">
          <div className="p-4 border-b bg-muted/15 flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[240px] max-w-md">
              <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={walletSearch}
                onChange={(e) => {
                  setWalletPage(1);
                  setWalletSearch(e.target.value);
                }}
                placeholder="Tìm theo tên hoặc email học viên..."
                className="pl-9 bg-background"
              />
            </div>
            <div className="text-xs font-medium text-muted-foreground">
              Tổng số dư đang giữ hộ:{" "}
              <span className="font-bold text-foreground tabular-nums">{formatVND(summary.totalWalletVndHeld)}</span>
            </div>
          </div>

          {loadingWallets ? (
            <div className="py-16 flex items-center justify-center text-muted-foreground gap-2">
              <Loader2 className="w-5 h-5 animate-spin" />
              <span>Đang tải dữ liệu ví học viên...</span>
            </div>
          ) : wallets.length === 0 ? (
            <div className="py-16 text-center text-muted-foreground">
              <Wallet className="w-10 h-10 mx-auto mb-2.5 opacity-25" />
              <p>Hiện chưa có tài khoản nào còn số dư VNĐ trong Ví LexiCore.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="pl-6">Học viên</TableHead>
                    <TableHead>Số dư Ví (VNĐ)</TableHead>
                    <TableHead>Tài sản ảo hiện có</TableHead>
                    <TableHead>Đơn thành công</TableHead>
                    <TableHead className="pr-6 text-right">Giao dịch gần nhất</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {wallets.map((w) => (
                    <TableRow key={w.user_id} className="hover:bg-muted/40">
                      <TableCell className="pl-6 py-3.5">
                        <div className="font-semibold text-sm text-foreground">{w.full_name}</div>
                        <div className="text-xs text-muted-foreground">{w.email}</div>
                      </TableCell>
                      <TableCell className="py-3.5 font-bold text-sm text-emerald-600 dark:text-emerald-400 tabular-nums">
                        {formatVND(Number(w.vnd_balance || 0))}
                      </TableCell>
                      <TableCell className="py-3.5">
                        <div className="flex items-center gap-3 text-xs font-semibold tabular-nums">
                          <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                            <CircleDollarSign className="w-3.5 h-3.5" /> {Number(w.coin_balance || 0).toLocaleString("vi-VN")}
                          </span>
                          <span className="inline-flex items-center gap-1 text-fuchsia-600 dark:text-fuchsia-400">
                            <Gem className="w-3.5 h-3.5" /> {Number(w.diamond_balance || 0).toLocaleString("vi-VN")}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="py-3.5 text-sm font-semibold tabular-nums">
                        {Number(w.paid_orders_count || 0)} đơn
                      </TableCell>
                      <TableCell className="py-3.5 pr-6 text-right text-xs text-muted-foreground tabular-nums">
                        {w.last_paid_at ? new Date(w.last_paid_at).toLocaleString("vi-VN") : "Chưa phát sinh"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
          <FinancePaginationBar
            pagination={walletPagination}
            onPageChange={setWalletPage}
          />
        </div>
      )}

      {/* ── POPUP CHI TIẾT HÓA ĐƠN (GET /api/payment/invoice/:orderId) ── */}
      <Dialog
        open={invoiceModalOpen}
        onOpenChange={(open) => {
          if (!open && !actionBusy) {
            setInvoiceModalOpen(false);
            setSelectedInvoice(null);
          }
        }}
      >
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-xl">
              <FileText className="w-5 h-5 text-primary shrink-0" />
              Chi tiết Hóa đơn điện tử
            </DialogTitle>
            <DialogDescription>
              Dữ liệu truy xuất trực tiếp từ đơn thanh toán phục vụ đối soát và xuất chứng từ.
            </DialogDescription>
          </DialogHeader>

          {loadingInvoice ? (
            <div className="py-12 flex items-center justify-center gap-2 text-muted-foreground">
              <Loader2 className="w-5 h-5 animate-spin" />
              <span>Đang tải thông tin hóa đơn...</span>
            </div>
          ) : selectedInvoice ? (
            <div className="space-y-5 py-1">
              {/* Invoice Header Banner */}
              <div className="rounded-xl border bg-muted/35 p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Mã hóa đơn
                  </p>
                  <p className="font-mono font-bold text-base text-primary mt-0.5">
                    {selectedInvoice.invoiceNumber}
                  </p>
                  <p className="text-xs text-muted-foreground mt-1">
                    Mã đơn: <span className="font-mono font-semibold text-foreground">{selectedInvoice.orderCode}</span>
                    {selectedInvoice.orderNumber ? ` (Đơn #${selectedInvoice.orderNumber})` : ""}
                  </p>
                </div>
                <div className="text-right space-y-1">
                  <OrderStatusBadge status={selectedInvoice.rawStatus || selectedInvoice.status} />
                  <p className="text-xs text-muted-foreground tabular-nums">{selectedInvoice.date}</p>
                </div>
              </div>

              {/* Customer & Seller 2-col breakdown */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="rounded-xl border p-4 space-y-1.5 bg-card">
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Khách hàng
                  </p>
                  <p className="font-bold text-sm text-foreground">{selectedInvoice.customer.name}</p>
                  <p className="text-xs text-muted-foreground break-all">{selectedInvoice.customer.email}</p>
                </div>

                <div className="rounded-xl border p-4 space-y-1.5 bg-card">
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Đơn vị phát hành
                  </p>
                  <p className="font-bold text-sm text-foreground">{selectedInvoice.seller.companyName}</p>
                  <p className="text-xs text-muted-foreground">MST: {selectedInvoice.seller.taxCode}</p>
                  <p className="text-xs text-muted-foreground">{selectedInvoice.seller.email}</p>
                </div>
              </div>

              {/* Item & Payment Gateway Details */}
              <div className="rounded-xl border overflow-hidden">
                <div className="px-4 py-2.5 bg-muted/40 border-b text-xs font-semibold uppercase tracking-wider text-muted-foreground flex justify-between">
                  <span>Nội dung dịch vụ</span>
                  <span>Thành tiền</span>
                </div>
                <div className="p-4 flex items-center justify-between gap-4">
                  <div>
                    <p className="font-semibold text-sm text-foreground">{selectedInvoice.item.name}</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      Phương thức: <span className="font-medium text-foreground">{selectedInvoice.paymentMethod}</span>
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5 font-mono break-all">
                      Mã tham chiếu cổng: {selectedInvoice.gatewayTxnId || "Chưa ghi nhận"}
                    </p>
                    <p className="text-[11px] text-muted-foreground mt-0.5 font-mono break-all">
                      Order UUID: {selectedInvoice.orderId}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    {Number(selectedInvoice.discountVnd || 0) > 0 && selectedInvoice.originalAmountVnd && (
                      <div className="text-xs text-muted-foreground space-y-0.5 mb-1">
                        <p className="line-through tabular-nums">{formatVND(selectedInvoice.originalAmountVnd)}</p>
                        <p className="font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                          {selectedInvoice.voucherLabel || "Voucher"}: -{formatVND(Number(selectedInvoice.discountVnd || 0))}
                        </p>
                      </div>
                    )}
                    <p className="text-lg font-extrabold text-primary tabular-nums">
                      {formatVND(selectedInvoice.amountVnd)}
                    </p>
                    <p className="text-xs text-muted-foreground">Số lượng: {selectedInvoice.item.quantity}</p>
                  </div>
                </div>
              </div>
            </div>
          ) : null}

          <DialogFooter className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t">
            <div className="flex items-center gap-2">
              {selectedInvoice && (selectedInvoice.rawStatus === "PENDING" || selectedInvoice.status === "PENDING") && (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    className="text-rose-600 border-rose-500/35 hover:bg-rose-500/10"
                    onClick={() =>
                      setConfirmAction({
                        type: "cancel",
                        orderId: selectedInvoice.orderId,
                        orderCode: selectedInvoice.orderCode,
                        amountVnd: selectedInvoice.amountVnd,
                        customerName: selectedInvoice.customer.name,
                      })
                    }
                  >
                    <Ban className="w-4 h-4 mr-1.5" /> Hủy đơn chờ
                  </Button>
                  <Button
                    size="sm"
                    className="bg-emerald-600 hover:bg-emerald-700 text-white"
                    onClick={() => {
                      setApproveNote("");
                      setConfirmAction({
                        type: "approve",
                        orderId: selectedInvoice.orderId,
                        orderCode: selectedInvoice.orderCode,
                        amountVnd: selectedInvoice.amountVnd,
                        customerName: selectedInvoice.customer.name,
                      });
                    }}
                  >
                    <ShieldCheck className="w-4 h-4 mr-1.5" /> Kích hoạt thủ công
                  </Button>
                </>
              )}
            </div>

            <div className="flex items-center gap-2 ml-auto">
              <Button variant="ghost" onClick={() => setInvoiceModalOpen(false)}>
                Đóng
              </Button>
              {selectedInvoice && (
                <Button onClick={handleDownloadInvoicePdf} disabled={exportingPdf}>
                  {exportingPdf ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : <Download className="w-4 h-4 mr-1.5" />}
                  Tải Hóa đơn PDF
                </Button>
              )}
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── CONFIRM DIALOG: KÍCH HOẠT THỦ CÔNG / HỦY ĐƠN PENDING ── */}
      <Dialog
        open={confirmAction !== null}
        onOpenChange={(open) => {
          if (!open && !actionBusy) {
            setConfirmAction(null);
            setApproveNote("");
          }
        }}
      >
        {confirmAction && (
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle className={confirmAction.type === "approve" ? "text-emerald-600" : "text-destructive"}>
                {confirmAction.type === "approve"
                  ? "Xác nhận kích hoạt đơn hàng thủ công"
                  : "Xác nhận hủy đơn hàng chờ"}
              </DialogTitle>
              <DialogDescription>
                {confirmAction.type === "approve"
                  ? `Xác nhận bạn đã kiểm tra sao kê và nhận đủ ${formatVND(confirmAction.amountVnd)} từ ${confirmAction.customerName} cho đơn ${confirmAction.orderCode}. Hệ thống sẽ cộng quyền lợi gói / nạp ví ngay lập tức.`
                  : `Đơn ${confirmAction.orderCode} (${formatVND(confirmAction.amountVnd)}) của ${confirmAction.customerName} sẽ chuyển sang trạng thái CANCELLED.`}
              </DialogDescription>
            </DialogHeader>

            {confirmAction.type === "approve" && (
              <div className="space-y-2 py-1">
                <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Ghi chú đối soát (tùy chọn)
                </label>
                <Input
                  value={approveNote}
                  onChange={(e) => setApproveNote(e.target.value)}
                  placeholder="VD: Đã nhận CK ngân hàng BIDV lúc 14:20"
                />
              </div>
            )}

            <DialogFooter className="gap-2">
              <Button variant="outline" onClick={() => setConfirmAction(null)} disabled={actionBusy}>
                Quay lại
              </Button>
              <Button
                variant={confirmAction.type === "cancel" ? "destructive" : "default"}
                className={confirmAction.type === "approve" ? "bg-emerald-600 hover:bg-emerald-700 text-white" : ""}
                onClick={handleExecuteConfirmAction}
                disabled={actionBusy}
              >
                {actionBusy && <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />}
                {confirmAction.type === "approve" ? "Xác nhận kích hoạt" : "Hủy đơn hàng"}
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
