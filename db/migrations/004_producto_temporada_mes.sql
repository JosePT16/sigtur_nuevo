-- El importador proporciona fuente_producto y ejecuta el DDL y COPY en una transacción.
DO $$ BEGIN
    IF EXISTS (SELECT FROM (
        SELECT p.id_producto,p.nombre,d.nombre AS destino FROM producto_turistico p JOIN destino_turistico d USING(id_destino)
        EXCEPT SELECT id_producto,producto,destino FROM fuente_producto
    ) diferencias) OR (SELECT count(*) FROM fuente_producto) <> (SELECT count(*) FROM producto_turistico)
    THEN RAISE EXCEPTION 'Cambió la lista de productos durante la conciliación'; END IF;
END $$;
CREATE TABLE producto_temporada_mes (
    id_producto bigint REFERENCES producto_turistico ON DELETE CASCADE,
    numero_mes smallint REFERENCES mes,
    temporada_visita smallint CHECK (temporada_visita IN (0, 1)),
    PRIMARY KEY (id_producto, numero_mes)
);
COMMENT ON COLUMN producto_temporada_mes.temporada_visita IS
    '1: mes de visita indicado; 0: fuera del período indicado o temporada baja explícita; NULL: sin información suficiente.';
CREATE VIEW producto_calendario_visita AS
SELECT p.id_producto, p.id_destino, p.nombre AS producto,
    max(t.temporada_visita) FILTER (WHERE t.numero_mes = 1) AS enero,
    max(t.temporada_visita) FILTER (WHERE t.numero_mes = 2) AS febrero,
    max(t.temporada_visita) FILTER (WHERE t.numero_mes = 3) AS marzo,
    max(t.temporada_visita) FILTER (WHERE t.numero_mes = 4) AS abril,
    max(t.temporada_visita) FILTER (WHERE t.numero_mes = 5) AS mayo,
    max(t.temporada_visita) FILTER (WHERE t.numero_mes = 6) AS junio,
    max(t.temporada_visita) FILTER (WHERE t.numero_mes = 7) AS julio,
    max(t.temporada_visita) FILTER (WHERE t.numero_mes = 8) AS agosto,
    max(t.temporada_visita) FILTER (WHERE t.numero_mes = 9) AS septiembre,
    max(t.temporada_visita) FILTER (WHERE t.numero_mes = 10) AS octubre,
    max(t.temporada_visita) FILTER (WHERE t.numero_mes = 11) AS noviembre,
    max(t.temporada_visita) FILTER (WHERE t.numero_mes = 12) AS diciembre
FROM producto_turistico p LEFT JOIN producto_temporada_mes t USING (id_producto)
GROUP BY p.id_producto;
