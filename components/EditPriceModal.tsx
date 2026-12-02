import React, { useState, useEffect } from 'react';
import { UserProfile, FreightPricingType } from '../types';
import type { Cargo, Shipment, User } from '../types';

export interface EditPricePayload {
  newTotal: number;
  newRate?: number;
  newCompanyRate?: number;
  freightPricingType?: FreightPricingType;
  fixedCompanyFreight?: number;
}

interface EditPriceModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (data: EditPricePayload) => Promise<void> | void;
  shipment: Shipment;
  cargo?: Cargo;
  currentUser: User;
}

const EditPriceModal: React.FC<EditPriceModalProps> = ({ isOpen, onClose, onSave, shipment, cargo, currentUser }) => {
  const [pricingType, setPricingType] = useState<FreightPricingType>(FreightPricingType.PorTonelada);
  const [totalPrice, setTotalPrice] = useState(0);
  const [pricePerTon, setPricePerTon] = useState(0);
  const [companyPricePerTon, setCompanyPricePerTon] = useState(0);
  const [fixedCompanyTotal, setFixedCompanyTotal] = useState(0);
  const [isSaving, setIsSaving] = useState(false);

  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);
  };

  useEffect(() => {
    if (shipment && isOpen) {
      const effectiveType =
        shipment.freightPricingType ??
        cargo?.freightPricingType ??
        FreightPricingType.PorTonelada;
      const isFixed = effectiveType === FreightPricingType.FreteFechado;
      setPricingType(isFixed ? FreightPricingType.FreteFechado : FreightPricingType.PorTonelada);

      const tonnage = Number(shipment.shipmentTonnage) || 0;
      const total = Number(shipment.driverFreightValue) || 0;
      const perTon = shipment.driverFreightRateSnapshot || (tonnage > 0 ? total / tonnage : 0);
      const compRate = Number(shipment.companyFreightRateSnapshot ?? cargo?.companyFreightValuePerTon ?? 0);
      const compFixed = Number(
        shipment.fixedCompanyFreight ??
        (isFixed ? (shipment.companyFreightRateSnapshot ?? cargo?.fixedCompanyFreight ?? compRate) : compRate * tonnage)
      );

      setTotalPrice(total);
      setPricePerTon(perTon);
      setCompanyPricePerTon(compRate);
      setFixedCompanyTotal(compFixed);
    }
  }, [shipment, cargo, isOpen]);

  const handleModeSwitch = (nextMode: FreightPricingType) => {
    if (nextMode === pricingType) return;
    const tonnage = Number(shipment.shipmentTonnage) || 0;
    if (nextMode === FreightPricingType.FreteFechado) {
      // Ao mudar para Fechado, mantém os totais atuais como base editável
      const currentCompTotal = companyPricePerTon * (tonnage > 0 ? tonnage : 1);
      setFixedCompanyTotal(Number((fixedCompanyTotal || currentCompTotal).toFixed(2)));
    } else {
      // Ao mudar para Por Tonelada, recalcula por tonelada se houver tonelagem
      if (tonnage > 0) {
        setPricePerTon(Number((totalPrice / tonnage).toFixed(2)));
        if (fixedCompanyTotal > 0) {
          setCompanyPricePerTon(Number((fixedCompanyTotal / tonnage).toFixed(2)));
        }
      }
    }
    setPricingType(nextMode);
  };

  const handleTotalPriceChange = (newTotal: number) => {
    setTotalPrice(newTotal);
    if (shipment && shipment.shipmentTonnage > 0) {
      setPricePerTon(newTotal / shipment.shipmentTonnage);
    }
  };

  const handlePricePerTonChange = (newPerTon: number) => {
    setPricePerTon(newPerTon);
    if (shipment) {
      setTotalPrice(newPerTon * shipment.shipmentTonnage);
    }
  };

  const canEditCompanyPrice = [UserProfile.Admin, UserProfile.Diretor].includes(currentUser.profile as UserProfile);

  const handleSave = async () => {
    if (isSaving) return;
    setIsSaving(true);
    try {
      const isFixed = pricingType === FreightPricingType.FreteFechado;
      const tonnage = Number(shipment.shipmentTonnage) || 0;
      const finalDriverRate = isFixed
        ? (tonnage > 0 ? totalPrice / tonnage : totalPrice)
        : pricePerTon;

      await onSave({
        newTotal: totalPrice,
        newRate: finalDriverRate,
        newCompanyRate: canEditCompanyPrice
          ? (isFixed ? fixedCompanyTotal : companyPricePerTon)
          : undefined,
        freightPricingType: pricingType,
        fixedCompanyFreight: isFixed ? (canEditCompanyPrice ? fixedCompanyTotal : shipment.fixedCompanyFreight) : undefined,
      });
      onClose();
    } catch (err) {
      console.error('Erro ao salvar alteração de preço:', err);
    } finally {
      setIsSaving(false);
    }
  };

  if (!isOpen) return null;

  const isFixed = pricingType === FreightPricingType.FreteFechado;
  const tonnage = Number(shipment.shipmentTonnage) || 0;
  const effectiveCompanyTotal = isFixed ? fixedCompanyTotal : companyPricePerTon * tonnage;
  const estimatedMarginDiff = effectiveCompanyTotal - totalPrice;
  const currentBalance = totalPrice - (shipment.advanceValue || 0);

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 z-50 flex justify-center items-center p-4">
      <div className="bg-white dark:bg-gray-800 rounded-xl shadow-xl p-6 md:p-8 max-w-lg w-full border border-gray-100 dark:border-gray-700">
        <h2 className="text-2xl font-bold mb-1 text-gray-800 dark:text-white">Alterar Preço do Frete</h2>
        <p className="mb-5 text-sm text-gray-500 dark:text-gray-400">
          Embarque: <span className="font-mono font-medium text-primary dark:text-blue-400">{shipment.id}</span>
          {' • '}
          <span>{tonnage.toLocaleString('pt-BR')} ton</span>
        </p>

        {/* Seletor de Modalidade do Cálculo */}
        <div className="mb-5">
          <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-2">
            Modalidade de Cálculo do Frete
          </label>
          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-gray-100 dark:bg-gray-900/70 border border-gray-200 dark:border-gray-700">
            <button
              type="button"
              onClick={() => handleModeSwitch(FreightPricingType.PorTonelada)}
              className={`py-2 px-3 rounded-lg text-xs font-bold transition-all ${
                !isFixed
                  ? 'bg-white dark:bg-gray-700 text-primary dark:text-blue-400 shadow-sm'
                  : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200'
              }`}
            >
              ⚖️ Por Tonelada (R$/ton)
            </button>
            <button
              type="button"
              onClick={() => handleModeSwitch(FreightPricingType.FreteFechado)}
              className={`py-2 px-3 rounded-lg text-xs font-bold transition-all ${
                isFixed
                  ? 'bg-amber-500 text-white shadow-sm'
                  : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200'
              }`}
            >
              🔒 Frete Fechado (Valor Total)
            </button>
          </div>
        </div>

        <div className="space-y-5">
          {isFixed ? (
            <div>
              <label htmlFor="total-price-fixed" className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1">
                Frete Motorista Fechado (Valor Total R$)
              </label>
              <div className="relative rounded-md shadow-sm">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                  <span className="text-gray-500 sm:text-sm font-bold">R$</span>
                </div>
                <input
                  type="number"
                  id="total-price-fixed"
                  className="focus:ring-amber-500 focus:border-amber-500 block w-full pl-10 pr-4 py-2.5 sm:text-sm border-2 border-amber-400/40 rounded-lg dark:bg-gray-700 dark:text-white font-bold text-lg"
                  placeholder="0,00"
                  value={totalPrice || ''}
                  onChange={(e) => handleTotalPriceChange(Number(e.target.value))}
                  step="0.01"
                />
              </div>
              <p className="mt-1 text-[11px] text-amber-600 dark:text-amber-400 font-medium">
                Valor cheio pago ao motorista pela viagem, independente da tonelagem ({tonnage.toLocaleString('pt-BR')} t).
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="price-per-ton" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Frete Motorista (por Ton)
                </label>
                <div className="relative rounded-md shadow-sm">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                    <span className="text-gray-500 sm:text-sm">R$</span>
                  </div>
                  <input
                    type="number"
                    name="price-per-ton"
                    id="price-per-ton"
                    className="focus:ring-primary focus:border-primary block w-full pl-8 pr-4 py-2 sm:text-sm border-gray-300 rounded-md dark:bg-gray-700 dark:border-gray-600 dark:text-white"
                    placeholder="0,00"
                    value={pricePerTon || ''}
                    onChange={(e) => handlePricePerTonChange(Number(e.target.value))}
                    step="0.01"
                    disabled={!shipment || shipment.shipmentTonnage <= 0}
                  />
                </div>
              </div>
              <div>
                <label htmlFor="total-price" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Total Motorista
                </label>
                <div className="relative rounded-md shadow-sm">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                    <span className="text-gray-500 sm:text-sm">R$</span>
                  </div>
                  <input
                    type="number"
                    name="total-price"
                    id="total-price"
                    className="focus:ring-primary focus:border-primary block w-full pl-8 pr-4 py-2 sm:text-sm border-gray-300 rounded-md dark:bg-gray-700 dark:border-gray-600 dark:text-white"
                    placeholder="0,00"
                    value={totalPrice || ''}
                    onChange={(e) => handleTotalPriceChange(Number(e.target.value))}
                    step="0.01"
                  />
                </div>
              </div>
            </div>
          )}

          {canEditCompanyPrice && (
            <div className="pt-4 border-t dark:border-gray-700">
              <label htmlFor="company-price" className="block text-sm font-bold text-primary dark:text-blue-400 mb-2 uppercase tracking-tight">
                {isFixed ? 'Frete Empresa Fechado (Valor Total R$)' : 'Preço Frete Empresa (por Ton)'}
              </label>
              <div className="relative rounded-md shadow-sm">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                  <span className="text-gray-500 sm:text-sm font-bold">R$</span>
                </div>
                <input
                  type="number"
                  id="company-price"
                  className="focus:ring-primary focus:border-primary block w-full pl-10 pr-4 py-2.5 sm:text-sm border-2 border-primary/20 rounded-md dark:bg-gray-700 dark:border-primary/30 dark:text-white font-bold text-lg"
                  placeholder="0,00"
                  value={(isFixed ? fixedCompanyTotal : companyPricePerTon) || ''}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    if (isFixed) setFixedCompanyTotal(val);
                    else setCompanyPricePerTon(val);
                  }}
                  step="0.01"
                />
              </div>
              <p className="mt-1 text-[10px] text-gray-500 uppercase font-semibold">
                {isFixed
                  ? 'Valor total cheio que a empresa recebe neste embarque (sem multiplicar pela tonelagem).'
                  : 'Alterar o valor que a empresa recebe por tonelada neste embarque.'}
              </p>
            </div>
          )}

          {/* Resumo do Saldo e Lucro da Diferença */}
          <div className="p-4 bg-emerald-50/50 dark:bg-emerald-900/10 rounded-lg border border-emerald-100 dark:border-emerald-800/50">
            <div className="space-y-2">
              {canEditCompanyPrice && (
                <>
                  <div className="flex justify-between items-center text-xs">
                    <span className="text-gray-600 dark:text-gray-400">Total Frete Empresa ({isFixed ? 'Fechado' : `${tonnage.toLocaleString('pt-BR')} t`}):</span>
                    <span className="font-bold text-blue-600 dark:text-blue-400">{formatCurrency(effectiveCompanyTotal)}</span>
                  </div>
                  <div className="flex justify-between items-center text-xs">
                    <span className="text-gray-600 dark:text-gray-400">Lucro da Diferença (Empresa - Motorista):</span>
                    <span className={`font-bold ${estimatedMarginDiff >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
                      {formatCurrency(estimatedMarginDiff)}
                    </span>
                  </div>
                  <div className="border-t border-emerald-200/60 dark:border-emerald-800/40 my-1" />
                </>
              )}
              <div className="flex justify-between items-center text-xs">
                <span className="text-gray-600 dark:text-gray-400">Novo Total Motorista:</span>
                <span className="font-semibold text-gray-800 dark:text-white">{formatCurrency(totalPrice)}</span>
              </div>
              <div className="flex justify-between items-center text-xs">
                <span className="text-gray-600 dark:text-gray-400">Adiantamento já pago:</span>
                <span className="font-semibold text-red-600 dark:text-red-400">(- {formatCurrency(shipment.advanceValue || 0)})</span>
              </div>
              <div className="pt-2 border-t border-emerald-200 dark:border-emerald-800/50 flex justify-between items-center">
                <span className="text-sm font-bold text-emerald-800 dark:text-emerald-400">Novo Saldo a Pagar:</span>
                <span className="text-lg font-black text-emerald-700 dark:text-emerald-400">{formatCurrency(currentBalance)}</span>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-6 flex flex-col-reverse sm:flex-row justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="py-2.5 px-6 bg-gray-100 text-gray-700 font-medium rounded-lg hover:bg-gray-200 dark:bg-gray-700 dark:text-gray-200 dark:hover:bg-gray-600 transition-all disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving}
            className="py-2.5 px-6 bg-primary text-white font-bold rounded-lg hover:bg-primary-dark shadow-md shadow-primary/20 transition-all flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {isSaving ? 'Salvando...' : 'Salvar Alteração'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default EditPriceModal;
