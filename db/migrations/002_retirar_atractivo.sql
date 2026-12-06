-- Se ejecuta después de conciliar la nueva carga. RESTRICT es intencional.
ALTER TABLE destino_turistico DROP CONSTRAINT destino_requiere_atractivo_principal;
ALTER TABLE principal_origen_pais DROP CONSTRAINT principal_origen_pais_id_atractivo_fkey;
ALTER TABLE principal_origen_region DROP CONSTRAINT principal_origen_region_id_atractivo_fkey;
-- Estas tablas no tienen registros en el inventario de origen. Impide que un
-- ID antiguo coincida por casualidad con un código del nuevo inventario.
DO $$ BEGIN
    IF EXISTS (SELECT FROM principal_origen_pais) OR EXISTS (SELECT FROM principal_origen_region) THEN
        RAISE EXCEPTION 'Hay orígenes de visitantes que requieren conciliación antes del reemplazo';
    END IF;
END $$;
ALTER TABLE principal_origen_pais RENAME COLUMN id_atractivo TO id_recurso;
ALTER TABLE principal_origen_region RENAME COLUMN id_atractivo TO id_recurso;
ALTER TABLE principal_origen_pais ADD FOREIGN KEY (id_recurso) REFERENCES recurso_principal;
ALTER TABLE principal_origen_region ADD FOREIGN KEY (id_recurso) REFERENCES recurso_principal;
DROP TRIGGER validar_destino_producto ON producto_turistico;
DROP VIEW atractivo_detalle;
DROP TABLE atractivo_principal_producto, atractivo_principal, atractivo;
DROP FUNCTION validar_atractivo(), comprobar_atractivo(bigint), validar_destino_producto();
DROP TABLE subtipo_atractivo, tipo_atractivo, categoria_atractivo, jerarquia_atractivo, tipo_visitante;
