
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { Shipment, Cargo, Client, Product, Vehicle } from "../types";
import { formatLocationForPrint } from "./locationUtils";
import { findShipperReceiverByName } from "./shipperReceiverStorage";

export const COMPANY_MATRIZ_INFO = {
  name: "RODOCHAGAS LOGÍSTICA",
  razaoSocial: "RODOCHAGAS LOGÍSTICA E TRANSPORTES LTDA",
  cnpj: "57.359.600/0001-68",
  cnpjLine: "CNPJ: 57.359.600/0001-68",
  address: "Rua Monteiro Lobato, 325 - Vila Nova - Poços de Caldas/MG - 37701-110",
  city: "Poços de Caldas",
  state: "MG",
  email: "contato@rodochagas.com.br",
};

export function getStoredCompanyLogo(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return localStorage.getItem("rodochagas_companyLogo") || null;
  } catch {
    return null;
  }
}

export function addPdfLogo(
  doc: jsPDF,
  logo: string | null | undefined,
  opts: { x: number; y: number; width: number; height: number; align?: "left" | "right" | "center" }
): boolean {
  const effectiveLogo = logo || getStoredCompanyLogo();
  if (!effectiveLogo) return false;
  try {
    const format = effectiveLogo.includes("image/jpeg") || effectiveLogo.includes("image/jpg") ? "JPEG" : "PNG";
    doc.addImage(effectiveLogo, format, opts.x, opts.y, opts.width, opts.height);
    return true;
  } catch {
    return false;
  }
}

function normalizeOriginText(originOrCargo?: string | { origin?: string; originLocation?: string } | null): string {
  const raw = typeof originOrCargo === "string"
    ? originOrCargo
    : [originOrCargo?.origin, originOrCargo?.originLocation].filter(Boolean).join(" ");
  return String(raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .trim();
}

export function isGoiasOrigin(origin?: string | { origin?: string; originLocation?: string } | null, _extra?: any): boolean {
  const norm = normalizeOriginText(origin);
  return /(?:,\s*|-\s*|\/\s*|\s)GO(?:\b|$)/.test(norm) || norm.includes("GOIAS") || norm.includes("CATALAO") || norm.includes("RIO VERDE");
}

export function isMinasOrigin(origin?: string | { origin?: string; originLocation?: string } | null, _extra?: any): boolean {
  const norm = normalizeOriginText(origin);
  return /(?:,\s*|-\s*|\/\s*|\s)MG(?:\b|$)/.test(norm) || norm.includes("MINAS GERAIS") || norm.includes("POCOS DE CALDAS");
}

export function isSpOrigin(origin?: string | { origin?: string; originLocation?: string } | null, _extra?: any): boolean {
  const norm = normalizeOriginText(origin);
  return /(?:,\s*|-\s*|\/\s*|\s)SP(?:\b|$)/.test(norm) || norm.includes("SAO PAULO");
}

export const generateLoadingOrderPDF = (
  shipment: Shipment,
  cargo: Cargo,
  clients: Client[],
  products: Product[],
  vehicles: Vehicle[],
  companyLogo?: string | null,
  _extra?: any,
  options?: { returnBase64Only?: boolean }
): { base64: string; filename: string; sizeBytes: number } | void => {
  const doc = new jsPDF();
  const client = clients.find((c) => c.id === cargo.clientId);
  const product = products.find((p) => p.id === cargo.productId);
  const normalizePlate = (p: string | undefined | null) => p ? p.replace(/[^a-zA-Z0-9]/g, "").toLowerCase() : "";
  const mainVehicle = vehicles.find((v) => normalizePlate(v.plate) === normalizePlate(shipment.horsePlate));

  // Brand Colors
  const primaryBlue: [number, number, number] = [29, 59, 141]; // #1D3B8D
  const accentOrange: [number, number, number] = [241, 100, 33]; // #F16421
  const secondaryGray: [number, number, number] = [107, 114, 128]; // #6B7280

  // Constants
  const margin = 14;
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  // Draw Header background for branding
  doc.setFillColor(248, 250, 252); // light slate
  doc.rect(0, 0, pageWidth, 40, 'F');
  
  // Logo
  if (companyLogo) {
      try {
          doc.addImage(companyLogo, 'PNG', margin, 5, 35, 20); 
      } catch (e) {
          console.warn("Could not add company logo to PDF", e);
      }
  }

  // Company Info Header (Under the logo)
  doc.setFontSize(8);
  doc.setTextColor(secondaryGray[0], secondaryGray[1], secondaryGray[2]);
  doc.setFont("helvetica", "normal");
  doc.text("CNPJ: 57.359.600/0001-68", margin, 28);
  doc.text("Rua Monteiro Lobato, 325 - Vila Nova - Poços de Caldas/MG - 37701-110", margin, 32);
  doc.text("Autorização de Carregamento de Transportes", margin, 36);

  // Document ID & Date (Top Right)
  doc.setFontSize(10);
  doc.setTextColor(0);
  doc.setFont("helvetica", "bold");
  doc.text(`OC Nº: ${shipment.id}`, pageWidth - margin, 18, { align: 'right' });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.text(`Emissão: ${new Date().toLocaleString('pt-BR')}`, pageWidth - margin, 24, { align: 'right' });

  // Divider
  doc.setDrawColor(accentOrange[0], accentOrange[1], accentOrange[2]);
  doc.setLineWidth(1.5);
  doc.line(margin, 40, pageWidth - margin, 40);

  // Title Section
  doc.setFontSize(16);
  doc.setTextColor(primaryBlue[0], primaryBlue[1], primaryBlue[2]);
  doc.setFont("helvetica", "bold");
  doc.text("ORDEM DE CARREGAMENTO", pageWidth / 2, 53, { align: 'center' });

  // --- Carga Info ---
  doc.setFontSize(11);
  doc.setTextColor(primaryBlue[0], primaryBlue[1], primaryBlue[2]);
  doc.text("1. INFORMAÇÕES DA CARGA", margin, 68);

  const formattedOriginLoc = formatLocationForPrint(cargo.originLocation);
  const formattedDestLoc = formatLocationForPrint(cargo.destinationLocation);
  const originShipper = findShipperReceiverByName(cargo.originLocation);
  const destReceiver = findShipperReceiverByName(cargo.destinationLocation);

  const originDoc = originShipper?.documentNumber ? ` (${originShipper.documentType || 'DOC'}: ${originShipper.documentNumber})` : '';
  const destDoc = destReceiver?.documentNumber ? ` (${destReceiver.documentType || 'DOC'}: ${destReceiver.documentNumber})` : '';

  const originFull = formattedOriginLoc 
    ? `${cargo.origin} - ${formattedOriginLoc}${originDoc}`.toUpperCase()
    : (originShipper?.name ? `${cargo.origin} - ${originShipper.name}${originDoc}`.toUpperCase() : cargo.origin.toUpperCase());

  const destFull = formattedDestLoc 
    ? `${cargo.destination} - ${formattedDestLoc}${destDoc}`.toUpperCase()
    : (destReceiver?.name ? `${cargo.destination} - ${destReceiver.name}${destDoc}`.toUpperCase() : cargo.destination.toUpperCase());

  autoTable(doc, {
    startY: 71,
    head: [["Descrição do Requisito", "Informações Detalhadas"]],
    body: [
      ["CLIENTE / EMBARCADOR", (client?.nomeFantasia || client?.razaoSocial || cargo.clientId).toUpperCase()],
      ["PRODUTO / MERCADORIA", (product?.name || cargo.productId).toUpperCase()],
      ["PESO / TONELAGEM", `${shipment.shipmentTonnage.toLocaleString("pt-BR")} TON`],
      ["ORIGEM (EXPEDIDOR)", originFull],
      ["DESTINO (RECEBEDOR)", destFull],
      ["DATA PROGRAMADA", shipment.scheduledDate ? new Date(`${shipment.scheduledDate}T00:00:00`).toLocaleDateString('pt-BR') : 'N/A'],
    ],
    theme: "striped",
    headStyles: { fillColor: primaryBlue, fontSize: 10, fontStyle: 'bold' },
    bodyStyles: { fontSize: 9 },
    columnStyles: { 0: { fontStyle: 'bold', cellWidth: 55, textColor: primaryBlue } }
  });

  const driverY = (doc as any).lastAutoTable.finalY + 12;

  // --- Motorista & Veiculo Info ---
  doc.setFontSize(11);
  doc.setTextColor(primaryBlue[0], primaryBlue[1], primaryBlue[2]);
  doc.text("2. INFORMAÇÕES DO TRANSPORTADOR", margin, driverY);

  autoTable(doc, {
    startY: driverY + 3,
    head: [["Descrição", "Dados do Condutor e Veículo"]],
    body: [
      ["MOTORISTA", shipment.driverName.toUpperCase()],
      ["CPF DO CONDUTOR", shipment.driverCpf || "N/A"],
      ["TELEFONE CONTATO", shipment.driverContact || "N/A"],
      ["PLACA (CAVALO)", shipment.horsePlate.toUpperCase()],
      ["TIPO DE VEÍCULO", (mainVehicle?.setType || shipment.vehicleSetType || "N/A").toUpperCase()],
      ["CARROCERIA", (mainVehicle?.bodyType || shipment.vehicleBodyType || "N/A").toUpperCase()],
      ["PLACA(S) CARRETA(S)", [shipment.trailer1Plate, shipment.trailer2Plate, shipment.trailer3Plate].filter(Boolean).join(" / ").toUpperCase() || "N/A"],
      ["PROPRIETÁRIO / TITULAR", (shipment.anttOwnerIdentifier || shipment.ownerContact || "N/A").toUpperCase()],
    ],
    theme: "striped",
    headStyles: { fillColor: primaryBlue, fontSize: 10, fontStyle: 'bold' },
    bodyStyles: { fontSize: 9 },
    columnStyles: { 0: { fontStyle: 'bold', cellWidth: 55, textColor: primaryBlue } }
  });

  let currentY = (doc as any).lastAutoTable.finalY + 12;

  // Espaço antes do rodapé
  currentY += 5;


  // --- Footer / Signatures ---
  const footerY = Math.max(currentY + 25, pageHeight - 55);

  // Signature lines
  doc.setLineWidth(0.5);
  doc.setDrawColor(secondaryGray[0], secondaryGray[1], secondaryGray[2]);
  
  // Driver signature
  doc.line(margin, footerY, margin + 80, footerY);
  doc.setFontSize(8);
  doc.setTextColor(secondaryGray[0], secondaryGray[1], secondaryGray[2]);
  doc.text("ASSINATURA DO MOTORISTA", margin + 40, footerY + 5, { align: 'center' });
  doc.setFontSize(7);
  doc.text(shipment.driverName.toUpperCase(), margin + 40, footerY + 9, { align: 'center' });

  // Authority signature
  doc.line(pageWidth - margin - 80, footerY, pageWidth - margin, footerY);
  doc.setFontSize(8);
  doc.text("RODO CHAGAS - LOGÍSTICA", pageWidth - margin - 40, footerY + 5, { align: 'center' });
  doc.setFontSize(7);
  doc.text("AUTORIZAÇÃO DE CARREGAMENTO", pageWidth - margin - 40, footerY + 9, { align: 'center' });

  // Final Footer Note
  doc.setFontSize(7);
  doc.setTextColor(150);
  const footerText = "Este documento é exclusivo para controle interno de carregamento da RODO CHAGAS LOGÍSTICA. As informações aqui contidas são confidenciais.";
  doc.text(footerText, pageWidth / 2, pageHeight - 10, { align: 'center' });

  const filename = `OC_${shipment.id}_${shipment.horsePlate.toUpperCase()}.pdf`;

  if (options?.returnBase64Only) {
    const dataUri = doc.output('datauristring');
    const base64 = dataUri.includes(',') ? dataUri.split(',')[1] : dataUri;
    const sizeBytes = Math.round((base64.length * 3) / 4);
    return { base64, filename, sizeBytes };
  }

  // Save PDF
  doc.save(filename);
};

