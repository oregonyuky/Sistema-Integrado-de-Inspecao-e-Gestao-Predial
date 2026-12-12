-- Melhorias: NH01 passa a aceitar áreas como lazer e locais específicos (estacionamento já existia).
-- Migração separada porque valores novos de enum não podem ser usados na mesma transação em que são criados.
ALTER TYPE "building_type" ADD VALUE IF NOT EXISTS 'LEISURE';
ALTER TYPE "building_type" ADD VALUE IF NOT EXISTS 'SPECIFIC_AREA';
