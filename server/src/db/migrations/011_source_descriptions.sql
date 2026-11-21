-- What a professor says a piece of material is about, kept with it. It is shown to the
-- professor and under the material's title when an answer cites it. It is not searched.
ALTER TABLE sources ADD COLUMN description TEXT;
