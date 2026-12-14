-- Fotos de cada N-TY Session (galería bajo el reproductor en /sessions.html).
ALTER TABLE "Session" ADD COLUMN "photos" TEXT[] DEFAULT ARRAY[]::TEXT[];
