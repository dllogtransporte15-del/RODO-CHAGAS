-- Atualiza todos os cadastros de veículos na tabela public.vehicles para a nova nomenclatura de Tipo de Conjunto

UPDATE public.vehicles
SET set_type = CASE set_type
  WHEN 'Caminhão Truck' THEN 'TRUCK (3 EIXOS - 14 TON)'
  WHEN 'Truck' THEN 'TRUCK (3 EIXOS - 14 TON)'
  WHEN 'TRUCK' THEN 'TRUCK (3 EIXOS - 14 TON)'
  WHEN 'Bitruck' THEN 'BITRUCK (4 EIXOS - 20 TON)'
  WHEN 'BITRUCK' THEN 'BITRUCK (4 EIXOS - 20 TON)'
  WHEN 'LS Simples' THEN 'LS SIMPLES (5 EIXOS - 26,5 TON)'
  WHEN 'LS SIMPLES' THEN 'LS SIMPLES (5 EIXOS - 26,5 TON)'
  WHEN 'LS Trucada' THEN 'LS TRUCADA (6 EIXOS - 32 TON)'
  WHEN 'LS TRUCADA' THEN 'LS TRUCADA (6 EIXOS - 32 TON)'
  WHEN 'Vanderleia' THEN 'VANDERLÉIA (6 EIXOS - 34 TON)'
  WHEN 'Vanderléia' THEN 'VANDERLÉIA (6 EIXOS - 34 TON)'
  WHEN 'VANDERLEIA' THEN 'VANDERLÉIA (6 EIXOS - 34 TON)'
  WHEN 'Bitrem 7e' THEN 'BITREM (7 EIXOS - 38 TON)'
  WHEN 'BITREM 7E' THEN 'BITREM (7 EIXOS - 38 TON)'
  WHEN 'Bitrem 8e' THEN 'BITREM (8 EIXOS - 44 TON)'
  WHEN 'BITREM 8E' THEN 'BITREM (8 EIXOS - 44 TON)'
  WHEN 'Cavalo 4e' THEN 'CAVALO 4E (7 EIXOS - 38 TON)'
  WHEN 'CAVALO 4E' THEN 'CAVALO 4E (7 EIXOS - 38 TON)'
  WHEN 'Carreta 4e' THEN 'CARRETA 4E (7 EIXOS - 40 TON)'
  WHEN 'CARRETA 4E' THEN 'CARRETA 4E (7 EIXOS - 40 TON)'
  WHEN 'Rodotrem (3x3)' THEN 'RODOTREM (3X3) (9 EIXOS - 50 TON)'
  WHEN 'RODOTREM (3X3)' THEN 'RODOTREM (3X3) (9 EIXOS - 50 TON)'
  WHEN 'Rodotrem' THEN 'RODOTREM (9 EIXOS - 50 TON)'
  WHEN 'RODOTREM' THEN 'RODOTREM (9 EIXOS - 50 TON)'
  ELSE set_type
END
WHERE set_type IN (
  'Caminhão Truck', 'Truck', 'TRUCK',
  'Bitruck', 'BITRUCK',
  'LS Simples', 'LS SIMPLES',
  'LS Trucada', 'LS TRUCADA',
  'Vanderleia', 'Vanderléia', 'VANDERLEIA',
  'Bitrem 7e', 'BITREM 7E',
  'Bitrem 8e', 'BITREM 8E',
  'Cavalo 4e', 'CAVALO 4E',
  'Carreta 4e', 'CARRETA 4E',
  'Rodotrem (3x3)', 'RODOTREM (3X3)',
  'Rodotrem', 'RODOTREM'
);
