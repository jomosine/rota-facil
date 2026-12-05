export async function lookupCep(cep) {
  const clean = String(cep || '').replace(/\D/g, '');
  if (clean.length !== 8) {
    throw new Error('CEP deve conter 8 dígitos numéricos.');
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    const res = await fetch(`https://viacep.com.br/ws/${clean}/json/`, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });

    if (!res.ok) {
      throw new Error(`ViaCEP retornou status ${res.status}`);
    }

    const data = await res.json();
    if (data.erro) {
      throw new Error('CEP não encontrado no ViaCEP.');
    }

    return {
      cep: clean.replace(/^(\d{5})(\d{3})$/, '$1-$2'),
      street: data.logradouro || '',
      neighborhood: data.bairro || '',
      city: data.localidade || '',
      state: data.uf || '',
      complement: data.complemento || '',
    };
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error('Tempo esgotado ao consultar o ViaCEP.');
    }
    throw err;
  } finally {
    clearTimeout(timeout);
  }
}
