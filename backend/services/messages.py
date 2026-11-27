"""Messages serveur localisés.

Le backend émet historiquement ses messages métier en français
(HTTPException detail). Plutôt que de réécrire 200+ endpoints, on traduit
à la frontière HTTP : l'exception handler de server.py passe `detail` par
`tr()` selon l'en-tête Accept-Language envoyé par l'app (= langue du compte).

Les chaînes couvrent les messages les plus fréquents ; toute chaîne
inconnue passe inchangée (comportement dégradé = français, comme avant).
"""
from typing import Optional

LANGS = ("fr", "en", "es", "ar", "de", "it", "pt")
DEFAULT_LANG = "fr"


def _norm(lang: Optional[str]) -> str:
    l = (lang or "").split(",")[0].split("-")[0].strip().lower()
    return l if l in LANGS else DEFAULT_LANG


# fr → {en, es, ar, de, it, pt}
_MESSAGES = {
    "Transfert introuvable": {
        "en": "Transfer not found", "es": "Transferencia no encontrada",
        "ar": "التحويل غير موجود", "de": "Überweisung nicht gefunden",
        "it": "Trasferimento non trovato", "pt": "Transferência não encontrada"},
    "Utilisateur introuvable": {
        "en": "User not found", "es": "Usuario no encontrado",
        "ar": "المستخدم غير موجود", "de": "Benutzer nicht gefunden",
        "it": "Utente non trovato", "pt": "Utilizador não encontrado"},
    "Montant invalide": {
        "en": "Invalid amount", "es": "Importe no válido",
        "ar": "مبلغ غير صالح", "de": "Ungültiger Betrag",
        "it": "Importo non valido", "pt": "Montante inválido"},
    "Session introuvable": {
        "en": "Session not found", "es": "Sesión no encontrada",
        "ar": "الجلسة غير موجودة", "de": "Sitzung nicht gefunden",
        "it": "Sessione non trovata", "pt": "Sessão não encontrada"},
    "Portefeuille ou devise introuvable": {
        "en": "Wallet or currency not found", "es": "Billetera o divisa no encontrada",
        "ar": "المحفظة أو العملة غير موجودة", "de": "Wallet oder Währung nicht gefunden",
        "it": "Portafoglio o valuta non trovati", "pt": "Carteira ou moeda não encontrada"},
    "Solde insuffisant": {
        "en": "Insufficient balance", "es": "Saldo insuficiente",
        "ar": "رصيد غير كافٍ", "de": "Unzureichendes Guthaben",
        "it": "Saldo insufficiente", "pt": "Saldo insuficiente"},
    "Opération introuvable": {
        "en": "Operation not found", "es": "Operación no encontrada",
        "ar": "العملية غير موجودة", "de": "Vorgang nicht gefunden",
        "it": "Operazione non trovata", "pt": "Operação não encontrada"},
    "Bénéficiaire introuvable": {
        "en": "Beneficiary not found", "es": "Beneficiario no encontrado",
        "ar": "المستفيد غير موجود", "de": "Empfänger nicht gefunden",
        "it": "Beneficiario non trovato", "pt": "Beneficiário não encontrado"},
    "Profil agent introuvable": {
        "en": "Agent profile not found", "es": "Perfil de agente no encontrado",
        "ar": "ملف الوكيل غير موجود", "de": "Agentenprofil nicht gefunden",
        "it": "Profilo agente non trovato", "pt": "Perfil de agente não encontrado"},
    "QR invalide": {
        "en": "Invalid QR code", "es": "QR no válido",
        "ar": "رمز QR غير صالح", "de": "Ungültiger QR-Code",
        "it": "QR non valido", "pt": "QR inválido"},
    "Code invalide": {
        "en": "Invalid code", "es": "Código no válido",
        "ar": "رمز غير صالح", "de": "Ungültiger Code",
        "it": "Codice non valido", "pt": "Código inválido"},
    "Code expiré — demandez un nouvel envoi": {
        "en": "Code expired — request a new one", "es": "Código expirado — solicita uno nuevo",
        "ar": "انتهت صلاحية الرمز — اطلب رمزًا جديدًا", "de": "Code abgelaufen — fordere einen neuen an",
        "it": "Codice scaduto — richiedine uno nuovo", "pt": "Código expirado — peça um novo"},
    "Code expiré — renvoyez un nouveau code": {
        "en": "Code expired — send a new code", "es": "Código expirado — envía un nuevo código",
        "ar": "انتهت صلاحية الرمز — أرسل رمزًا جديدًا", "de": "Code abgelaufen — sende einen neuen Code",
        "it": "Codice scaduto — invia un nuovo codice", "pt": "Código expirado — envia um novo código"},
    "Code devise invalide": {
        "en": "Invalid currency code", "es": "Código de divisa no válido",
        "ar": "رمز عملة غير صالح", "de": "Ungültiger Währungscode",
        "it": "Codice valuta non valido", "pt": "Código de moeda inválido"},
    "Choisissez deux devises différentes": {
        "en": "Choose two different currencies", "es": "Elige dos divisas diferentes",
        "ar": "اختر عملتين مختلفتين", "de": "Wähle zwei verschiedene Währungen",
        "it": "Scegli due valute diverse", "pt": "Escolhe duas moedas diferentes"},
    "Mot de passe trop court": {
        "en": "Password too short", "es": "Contraseña demasiado corta",
        "ar": "كلمة المرور قصيرة جدًا", "de": "Passwort zu kurz",
        "it": "Password troppo corta", "pt": "Palavra-passe demasiado curta"},
    "Mot de passe trop court (min 8 caractères)": {
        "en": "Password too short (min 8 characters)", "es": "Contraseña demasiado corta (mín. 8 caracteres)",
        "ar": "كلمة المرور قصيرة جدًا (8 أحرف على الأقل)", "de": "Passwort zu kurz (min. 8 Zeichen)",
        "it": "Password troppo corta (min 8 caratteri)", "pt": "Palavra-passe demasiado curta (mín. 8 caracteres)"},
    "Mot de passe actuel incorrect": {
        "en": "Current password is incorrect", "es": "La contraseña actual es incorrecta",
        "ar": "كلمة المرور الحالية غير صحيحة", "de": "Aktuelles Passwort ist falsch",
        "it": "Password attuale errata", "pt": "A palavra-passe atual está incorreta"},
    "Le PIN doit contenir 6 chiffres": {
        "en": "PIN must contain 6 digits", "es": "El PIN debe tener 6 dígitos",
        "ar": "يجب أن يحتوي الرمز على 6 أرقام", "de": "PIN muss 6 Ziffern enthalten",
        "it": "Il PIN deve contenere 6 cifre", "pt": "O PIN deve conter 6 dígitos"},
    "PIN non configuré": {
        "en": "PIN not configured", "es": "PIN no configurado",
        "ar": "لم يتم إعداد الرمز", "de": "PIN nicht eingerichtet",
        "it": "PIN non configurato", "pt": "PIN não configurado"},
    "PIN bloqué temporairement. Réessayez plus tard.": {
        "en": "PIN temporarily locked. Try again later.", "es": "PIN bloqueado temporalmente. Inténtalo más tarde.",
        "ar": "الرمز محظور مؤقتًا. حاول لاحقًا.", "de": "PIN vorübergehend gesperrt. Versuche es später erneut.",
        "it": "PIN bloccato temporaneamente. Riprova più tardi.", "pt": "PIN bloqueado temporariamente. Tenta mais tarde."},
    "Code PIN ou empreinte digitale requis": {
        "en": "PIN code or biometric required", "es": "Se requiere PIN o huella",
        "ar": "مطلوب رمز PIN أو بصمة", "de": "PIN oder Biometrie erforderlich",
        "it": "PIN o impronta richiesti", "pt": "PIN ou biometria obrigatórios"},
    "Autorisation biométrique invalide ou expirée": {
        "en": "Invalid or expired biometric authorization", "es": "Autorización biométrica inválida o expirada",
        "ar": "التفويض بالبصمة غير صالح أو منتهٍ", "de": "Biometrische Autorisierung ungültig oder abgelaufen",
        "it": "Autorizzazione biometrica non valida o scaduta", "pt": "Autorização biométrica inválida ou expirada"},
    "Token invalide": {
        "en": "Invalid token", "es": "Token no válido",
        "ar": "رمز غير صالح", "de": "Ungültiges Token",
        "it": "Token non valido", "pt": "Token inválido"},
    "Numéro invalide": {
        "en": "Invalid number", "es": "Número no válido",
        "ar": "رقم غير صالح", "de": "Ungültige Nummer",
        "it": "Numero non valido", "pt": "Número inválido"},
    "Ce numéro est déjà utilisé par un autre compte": {
        "en": "This number is already used by another account", "es": "Este número ya lo usa otra cuenta",
        "ar": "هذا الرقم مستخدم من حساب آخر", "de": "Diese Nummer wird bereits von einem anderen Konto verwendet",
        "it": "Questo numero è già usato da un altro account", "pt": "Este número já é utilizado por outra conta"},
    "Cette adresse est déjà utilisée par un autre compte": {
        "en": "This address is already used by another account", "es": "Esta dirección ya la usa otra cuenta",
        "ar": "هذا العنوان مستخدم من حساب آخر", "de": "Diese Adresse wird bereits von einem anderen Konto verwendet",
        "it": "Questo indirizzo è già usato da un altro account", "pt": "Este endereço já é utilizado por outra conta"},
    "Aucune modification fournie": {
        "en": "No changes provided", "es": "No se han proporcionado cambios",
        "ar": "لم يتم تقديم أي تعديل", "de": "Keine Änderungen angegeben",
        "it": "Nessuna modifica fornita", "pt": "Nenhuma alteração fornecida"},
    "Le montant doit être positif": {
        "en": "The amount must be positive", "es": "El importe debe ser positivo",
        "ar": "يجب أن يكون المبلغ موجبًا", "de": "Der Betrag muss positiv sein",
        "it": "L'importo deve essere positivo", "pt": "O montante deve ser positivo"},
    "Montant trop faible après conversion": {
        "en": "Amount too small after conversion", "es": "Importe demasiado bajo tras la conversión",
        "ar": "المبلغ صغير جدًا بعد التحويل", "de": "Betrag nach Umrechnung zu klein",
        "it": "Importo troppo basso dopo la conversione", "pt": "Montante demasiado baixo após conversão"},
    "Cet élément existe déjà": {
        "en": "This item already exists", "es": "Este elemento ya existe",
        "ar": "هذا العنصر موجود بالفعل", "de": "Dieses Element existiert bereits",
        "it": "Questo elemento esiste già", "pt": "Este elemento já existe"},
    "Une erreur interne est survenue. Réessayez.": {
        "en": "An internal error occurred. Please retry.", "es": "Ocurrió un error interno. Reintenta.",
        "ar": "حدث خطأ داخلي. حاول مجددًا.", "de": "Ein interner Fehler ist aufgetreten. Erneut versuchen.",
        "it": "Si è verificato un errore interno. Riprova.", "pt": "Ocorreu um erro interno. Tenta de novo."},
    "La devise du portefeuille a changé. Réessayez.": {
        "en": "Wallet currency has changed. Please retry.", "es": "La divisa de la billetera cambió. Reintenta.",
        "ar": "تغيرت عملة المحفظة. حاول مجددًا.", "de": "Wallet-Währung hat sich geändert. Erneut versuchen.",
        "it": "La valuta del portafoglio è cambiata. Riprova.", "pt": "A moeda da carteira mudou. Tenta de novo."},
    "Brouillon introuvable ou déjà utilisé": {
        "en": "Draft not found or already used", "es": "Borrador no encontrado o ya utilizado",
        "ar": "المسودة غير موجودة أو مستخدمة", "de": "Entwurf nicht gefunden oder bereits verwendet",
        "it": "Bozza non trovata o già utilizzata", "pt": "Rascunho não encontrado ou já utilizado"},
    "Un agent a déjà été assigné": {
        "en": "An agent has already been assigned", "es": "Ya se asignó un agente",
        "ar": "تم تعيين وكيل بالفعل", "de": "Ein Agent wurde bereits zugewiesen",
        "it": "Un agente è già stato assegnato", "pt": "Um agente já foi atribuído"},
    "Transfert déjà complété": {
        "en": "Transfer already completed", "es": "Transferencia ya completada",
        "ar": "التحويل مكتمل بالفعل", "de": "Überweisung bereits abgeschlossen",
        "it": "Trasferimento già completato", "pt": "Transferência já concluída"},
    "Le bénéficiaire a déjà retiré les fonds — annulation impossible": {
        "en": "The beneficiary has already collected the funds — cancellation impossible",
        "es": "El beneficiario ya retiró los fondos — cancelación imposible",
        "ar": "المستفيد استلم الأموال بالفعل — لا يمكن الإلغاء",
        "de": "Der Empfänger hat das Geld bereits abgeholt — Stornierung nicht möglich",
        "it": "Il beneficiario ha già ritirato i fondi — annullamento impossibile",
        "pt": "O beneficiário já levantou os fundos — cancelamento impossível"},
    "Impossible de s'envoyer à soi-même": {
        "en": "You cannot send to yourself", "es": "No puedes enviarte a ti mismo",
        "ar": "لا يمكنك الإرسال إلى نفسك", "de": "Du kannst nicht an dich selbst senden",
        "it": "Non puoi inviare a te stesso", "pt": "Não podes enviar para ti próprio"},
    "Destinataire introuvable": {
        "en": "Recipient not found", "es": "Destinatario no encontrado",
        "ar": "المستلم غير موجود", "de": "Empfänger nicht gefunden",
        "it": "Destinatario non trovato", "pt": "Destinatário não encontrado"},
    "Crédit destinataire échoué — débit annulé": {
        "en": "Recipient credit failed — debit cancelled", "es": "Fallo al acreditar — débito anulado",
        "ar": "فشل إيداع المستلم — أُلغي الخصم", "de": "Gutschrift fehlgeschlagen — Belastung storniert",
        "it": "Accredito destinatario fallito — addebito annullato", "pt": "Crédito do destinatário falhou — débito anulado"},
    "Ce QR a déjà été utilisé.": {
        "en": "This QR has already been used.", "es": "Este QR ya se usó.",
        "ar": "تم استخدام رمز QR هذا بالفعل.", "de": "Dieser QR-Code wurde bereits verwendet.",
        "it": "Questo QR è già stato usato.", "pt": "Este QR já foi utilizado."},
    "Ce QR a déjà été utilisé ou annulé.": {
        "en": "This QR has already been used or cancelled.", "es": "Este QR ya se usó o se canceló.",
        "ar": "تم استخدام رمز QR هذا أو إلغاؤه بالفعل.", "de": "Dieser QR-Code wurde bereits verwendet oder storniert.",
        "it": "Questo QR è già stato usato o annullato.", "pt": "Este QR já foi utilizado ou cancelado."},
    "QR expiré": {
        "en": "QR expired", "es": "QR expirado",
        "ar": "انتهت صلاحية رمز QR", "de": "QR-Code abgelaufen",
        "it": "QR scaduto", "pt": "QR expirado"},
    "Demande introuvable ou déjà traitée": {
        "en": "Request not found or already processed", "es": "Solicitud no encontrada o ya procesada",
        "ar": "الطلب غير موجود أو تمت معالجته", "de": "Anfrage nicht gefunden oder bereits bearbeitet",
        "it": "Richiesta non trovata o già elaborata", "pt": "Pedido não encontrado ou já processado"},
    "Cette demande a déjà été traitée": {
        "en": "This request has already been processed", "es": "Esta solicitud ya fue procesada",
        "ar": "تمت معالجة هذا الطلب بالفعل", "de": "Diese Anfrage wurde bereits bearbeitet",
        "it": "Questa richiesta è già stata elaborata", "pt": "Este pedido já foi processado"},
    "Payout introuvable ou déjà traité": {
        "en": "Payout not found or already processed", "es": "Pago no encontrado o ya procesado",
        "ar": "الدفعة غير موجودة أو تمت معالجتها", "de": "Auszahlung nicht gefunden oder bereits bearbeitet",
        "it": "Pagamento non trovato o già elaborato", "pt": "Pagamento não encontrado ou já processado"},
    "Portefeuille client introuvable": {
        "en": "Client wallet not found", "es": "Billetera del cliente no encontrada",
        "ar": "محفظة العميل غير موجودة", "de": "Kunden-Wallet nicht gefunden",
        "it": "Portafoglio cliente non trovato", "pt": "Carteira do cliente não encontrada"},
    "Réservé aux agents PAYBID": {
        "en": "Reserved for PAYBID agents", "es": "Reservado a agentes PAYBID",
        "ar": "مخصص لوكلاء PAYBID", "de": "Nur für PAYBID-Agenten",
        "it": "Riservato agli agenti PAYBID", "pt": "Reservado a agentes PAYBID"},
    "Réservé au responsable ou contrôleur de l'agence": {
        "en": "Reserved for the agency manager or controller", "es": "Reservado al responsable o controlador de la agencia",
        "ar": "مخصص لمدير الوكالة أو مراقبها", "de": "Nur für Agenturleiter oder Kontrolleur",
        "it": "Riservato al responsabile o controllore dell'agenzia", "pt": "Reservado ao responsável ou controlador da agência"},
    "Réservé au responsable de l'agence": {
        "en": "Reserved for the agency manager", "es": "Reservado al responsable de la agencia",
        "ar": "مخصص لمدير الوكالة", "de": "Nur für den Agenturleiter",
        "it": "Riservato al responsabile dell'agenzia", "pt": "Reservado ao responsável da agência"},
    "Guichet introuvable": {
        "en": "Counter not found", "es": "Ventanilla no encontrada",
        "ar": "الشباك غير موجود", "de": "Schalter nicht gefunden",
        "it": "Sportello non trovato", "pt": "Guiché não encontrado"},
    "Contact introuvable": {
        "en": "Contact not found", "es": "Contacto no encontrado",
        "ar": "جهة الاتصال غير موجودة", "de": "Kontakt nicht gefunden",
        "it": "Contatto non trovato", "pt": "Contacto não encontrado"},
    "Payload invalide": {
        "en": "Invalid payload", "es": "Datos no válidos",
        "ar": "بيانات غير صالحة", "de": "Ungültige Nutzdaten",
        "it": "Payload non valido", "pt": "Dados inválidos"},
    "Conversion incertaine — réessayez": {
        "en": "Conversion outcome uncertain — retry", "es": "Conversión incierta — reintenta",
        "ar": "نتيجة التحويل غير مؤكدة — حاول مجددًا", "de": "Umrechnung ungewiss — erneut versuchen",
        "it": "Conversione incerta — riprova", "pt": "Conversão incerta — tenta de novo"},
    "Crédit échoué — conversion annulée": {
        "en": "Credit failed — conversion cancelled", "es": "Fallo al acreditar — conversión anulada",
        "ar": "فشل الإيداع — أُلغي التحويل", "de": "Gutschrift fehlgeschlagen — Umrechnung storniert",
        "it": "Accredito fallito — conversione annullata", "pt": "Crédito falhou — conversão anulada"},
    "Cet email est déjà associé à un compte vérifié. Connectez-vous ou utilisez 'Mot de passe oublié'.": {
        "en": "This email is already linked to a verified account. Log in or use 'Forgot password'.", "es": "Este correo ya está asociado a una cuenta verificada. Inicia sesión o usa 'Olvidé mi contraseña'.",
        "ar": "هذا البريد الإلكتروني مرتبط بحساب موثّق. سجّل الدخول أو استخدم 'نسيت كلمة المرور'.", "de": "Diese E-Mail ist bereits mit einem verifizierten Konto verknüpft. Melden Sie sich an oder nutzen Sie 'Passwort vergessen'.",
        "it": "Questa email è già associata a un account verificato. Accedi o usa 'Password dimenticata'.", "pt": "Este email já está associado a uma conta verificada. Entre ou use 'Esqueci a senha'."},
    "Ce numéro de téléphone est déjà associé à un compte vérifié. Connectez-vous ou utilisez 'Mot de passe oublié'.": {
        "en": "This phone number is already linked to a verified account. Log in or use 'Forgot password'.", "es": "Este número de teléfono ya está asociado a una cuenta verificada. Inicia sesión o usa 'Olvidé mi contraseña'.",
        "ar": "رقم الهاتف هذا مرتبط بحساب موثّق. سجّل الدخول أو استخدم 'نسيت كلمة المرور'.", "de": "Diese Telefonnummer ist bereits mit einem verifizierten Konto verknüpft. Melden Sie sich an oder nutzen Sie 'Passwort vergessen'.",
        "it": "Questo numero di telefono è già associato a un account verificato. Accedi o usa 'Password dimenticata'.", "pt": "Este número de telefone já está associado a uma conta verificada. Entre ou use 'Esqueci a senha'."},
    "Un code de vérification est requis — demandez-en un nouveau.": {
        "en": "A verification code is required — request a new one.", "es": "Se requiere un código de verificación — solicita uno nuevo.",
        "ar": "رمز التحقق مطلوب — اطلب رمزًا جديدًا.", "de": "Ein Bestätigungscode ist erforderlich — fordern Sie einen neuen an.",
        "it": "È richiesto un codice di verifica — richiedine uno nuovo.", "pt": "É necessário um código de verificação — peça um novo."},
    "Non authentifié": {
        "en": "Not authenticated", "es": "No autenticado",
        "ar": "غير مصرّح", "de": "Nicht authentifiziert",
        "it": "Non autenticato", "pt": "Não autenticado"},
    "Session expirée": {
        "en": "Session expired", "es": "Sesión expirada",
        "ar": "انتهت الجلسة", "de": "Sitzung abgelaufen",
        "it": "Sessione scaduta", "pt": "Sessão expirada"},
    "Session invalide": {
        "en": "Invalid session", "es": "Sesión no válida",
        "ar": "جلسة غير صالحة", "de": "Ungültige Sitzung",
        "it": "Sessione non valida", "pt": "Sessão inválida"},
    "Code email incorrect": {
        "en": "Incorrect email code", "es": "Código de email incorrecto",
        "ar": "رمز البريد الإلكتروني غير صحيح", "de": "E-Mail-Code falsch",
        "it": "Codice email errato", "pt": "Código de email incorreto"},
    "Code SMS incorrect": {
        "en": "Incorrect SMS code", "es": "Código SMS incorrecto",
        "ar": "رمز الرسالة غير صحيح", "de": "SMS-Code falsch",
        "it": "Codice SMS errato", "pt": "Código SMS incorreto"},
    "Code de vérification incorrect": {
        "en": "Incorrect verification code", "es": "Código de verificación incorrecto",
        "ar": "رمز التحقق غير صحيح", "de": "Bestätigungscode falsch",
        "it": "Codice di verifica errato", "pt": "Código de verificação incorreto"},
    "Numéro incorrect pour ce pays": {
        "en": "Incorrect number for this country", "es": "Número incorrecto para este país",
        "ar": "رقم غير صحيح لهذا البلد", "de": "Nummer für dieses Land ungültig",
        "it": "Numero non corretto per questo paese", "pt": "Número incorreto para este país"},
    "Le numéro ne correspond pas au pays sélectionné": {
        "en": "The number does not match the selected country", "es": "El número no corresponde al país seleccionado",
        "ar": "الرقم لا يتطابق مع البلد المحدد", "de": "Die Nummer passt nicht zum gewählten Land",
        "it": "Il numero non corrisponde al paese selezionato", "pt": "O número não corresponde ao país selecionado"},
    "En attente de la confirmation du client.": {
        "en": "Waiting for client confirmation.", "es": "Esperando la confirmación del cliente.",
        "ar": "في انتظار تأكيد العميل.", "de": "Warten auf Kundenbestätigung.",
        "it": "In attesa della conferma del cliente.", "pt": "Aguardando a confirmação do cliente."},
    "Cette opération ne peut pas être finalisée ici.": {
        "en": "This operation cannot be finalized here.", "es": "Esta operación no se puede finalizar aquí.",
        "ar": "لا يمكن إتمام هذه العملية هنا.", "de": "Dieser Vorgang kann hier nicht abgeschlossen werden.",
        "it": "Questa operazione non può essere finalizzata qui.", "pt": "Esta operação não pode ser finalizada aqui."},
    "Ce transfert n'est plus disponible.": {
        "en": "This transfer is no longer available.", "es": "Esta transferencia ya no está disponible.",
        "ar": "هذا التحويل لم يعد متاحًا.", "de": "Diese Überweisung ist nicht mehr verfügbar.",
        "it": "Questo trasferimento non è più disponibile.", "pt": "Esta transferência já não está disponível."},
    "Annulation impossible à cette étape du transfert. Contactez le support.": {
        "en": "Cancellation is no longer possible at this stage. Contact support.", "es": "Ya no es posible cancelar en esta etapa. Contacta con soporte.",
        "ar": "لا يمكن الإلغاء في هذه المرحلة. اتصل بالدعم.", "de": "Eine Stornierung ist in dieser Phase nicht mehr möglich. Kontaktieren Sie den Support.",
        "it": "Annullamento non più possibile in questa fase. Contatta l'assistenza.", "pt": "O cancelamento já não é possível nesta etapa. Contacte o suporte."},
    "Relance impossible à cette étape du transfert.": {
        "en": "Resubmission not possible at this stage of the transfer.", "es": "No se puede reintentar en esta etapa de la transferencia.",
        "ar": "لا يمكن إعادة الإرسال في هذه المرحلة من التحويل.", "de": "Erneutes Senden in dieser Phase nicht möglich.",
        "it": "Nuovo invio non possibile in questa fase del trasferimento.", "pt": "Não é possível reenviar nesta etapa da transferência."},
    "Type d'opération inconnu.": {
        "en": "Unknown operation type.", "es": "Tipo de operación desconocido.",
        "ar": "نوع عملية غير معروف.", "de": "Unbekannter Vorgangstyp.",
        "it": "Tipo di operazione sconosciuto.", "pt": "Tipo de operação desconhecido."},
    "Changement d'état impossible pour cette opération.": {
        "en": "State change not possible for this operation.", "es": "Cambio de estado imposible para esta operación.",
        "ar": "تغيير الحالة غير ممكن لهذه العملية.", "de": "Statuswechsel für diesen Vorgang nicht möglich.",
        "it": "Cambio di stato impossibile per questa operazione.", "pt": "Mudança de estado impossível para esta operação."},
    "Le paiement mobile money a été refusé par l'opérateur. Réessayez ou contactez le support.": {
        "en": "The mobile money payment was declined by the operator. Retry or contact support.", "es": "El pago de mobile money fue rechazado por el operador. Reintenta o contacta con soporte.",
        "ar": "رفض المشغّل دفع الأموال عبر الهاتف. حاول مجددًا أو اتصل بالدعم.", "de": "Die Mobile-Money-Zahlung wurde vom Anbieter abgelehnt. Erneut versuchen oder Support kontaktieren.",
        "it": "Il pagamento mobile money è stato rifiutato dall'operatore. Riprova o contatta l'assistenza.", "pt": "O pagamento mobile money foi recusado pela operadora. Tente de novo ou contacte o suporte."},
    "Le retrait mobile money a été refusé par l'opérateur. Réessayez ou contactez le support.": {
        "en": "The mobile money withdrawal was declined by the operator. Retry or contact support.", "es": "El retiro de mobile money fue rechazado por el operador. Reintenta o contacta con soporte.",
        "ar": "رفض المشغّل سحب الأموال عبر الهاتف. حاول مجددًا أو اتصل بالدعم.", "de": "Die Mobile-Money-Auszahlung wurde vom Anbieter abgelehnt. Erneut versuchen oder Support kontaktieren.",
        "it": "Il prelievo mobile money è stato rifiutato dall'operatore. Riprova o contatta l'assistenza.", "pt": "O levantamento mobile money foi recusado pela operadora. Tente de novo ou contacte o suporte."},
    "Paiement PayPal non finalisé — réessayez ou contactez le support.": {
        "en": "PayPal payment not completed — retry or contact support.", "es": "Pago PayPal no completado — reintenta o contacta con soporte.",
        "ar": "لم يكتمل دفع PayPal — حاول مجددًا أو اتصل بالدعم.", "de": "PayPal-Zahlung nicht abgeschlossen — erneut versuchen oder Support kontaktieren.",
        "it": "Pagamento PayPal non completato — riprova o contatta l'assistenza.", "pt": "Pagamento PayPal não concluído — tente de novo ou contacte o suporte."},
    "Statut du transfert incompatible avec cette opération.": {
        "en": "Transfer status incompatible with this operation.", "es": "Estado de la transferencia incompatible con esta operación.",
        "ar": "حالة التحويل غير متوافقة مع هذه العملية.", "de": "Überweisungsstatus mit diesem Vorgang inkompatibel.",
        "it": "Stato del trasferimento incompatibile con questa operazione.", "pt": "Estado da transferência incompatível com esta operação."},
    "Ce transfert n'est pas en attente de remise.": {
        "en": "This transfer is not awaiting delivery.", "es": "Esta transferencia no está pendiente de entrega.",
        "ar": "هذا التحويل ليس في انتظار التسليم.", "de": "Diese Überweisung wartet nicht auf Übergabe.",
        "it": "Questo trasferimento non è in attesa di consegna.", "pt": "Esta transferência não está pendente de entrega."},
    "Ce transfert n'est pas disponible au retrait pour le moment.": {
        "en": "This transfer is not available for withdrawal right now.", "es": "Esta transferencia no está disponible para retiro por ahora.",
        "ar": "هذا التحويل غير متاح للسحب حاليًا.", "de": "Diese Überweisung ist derzeit nicht auszahlbar.",
        "it": "Questo trasferimento non è prelevabile al momento.", "pt": "Esta transferência não está disponível para levantamento de momento."},
    "Réponse du service de vérification inattendue — réessayez.": {
        "en": "Unexpected response from the verification service — retry.", "es": "Respuesta inesperada del servicio de verificación — reintenta.",
        "ar": "استجابة غير متوقعة من خدمة التحقق — حاول مجددًا.", "de": "Unerwartete Antwort des Verifizierungsdienstes — erneut versuchen.",
        "it": "Risposta inattesa dal servizio di verifica — riprova.", "pt": "Resposta inesperada do serviço de verificação — tente de novo."},
    "Ce transfert est déjà finalisé.": {
        "en": "This transfer is already finalized.", "es": "Esta transferencia ya está finalizada.",
        "ar": "هذا التحويل منجز بالفعل.", "de": "Diese Überweisung ist bereits abgeschlossen.",
        "it": "Questo trasferimento è già finalizzato.", "pt": "Esta transferência já está finalizada."},
    "Token CSRF manquant": {
        "en": "Missing CSRF token", "es": "Token CSRF ausente",
        "ar": "رمز CSRF مفقود", "de": "CSRF-Token fehlt",
        "it": "Token CSRF mancante", "pt": "Token CSRF ausente"},
    "Token CSRF invalide": {
        "en": "Invalid CSRF token", "es": "Token CSRF no válido",
        "ar": "رمز CSRF غير صالح", "de": "CSRF-Token ungültig",
        "it": "Token CSRF non valido", "pt": "Token CSRF inválido"},
}

# Deuxième lot de traductions (messages_extra.py) — fusionné ici pour garder
# ce fichier lisible.
from services.messages_extra import _EXTRA
_MESSAGES.update(_EXTRA)


def tr(detail: str, lang: Optional[str]) -> str:
    """Traduit un message `detail` serveur dans la langue demandée.

    Chaîne inconnue → inchangée (dégradé = français, comme aujourd'hui)."""
    if not isinstance(detail, str):
        return detail
    l = _norm(lang)
    if l == "fr":
        return detail
    entry = _MESSAGES.get(detail)
    return (entry or {}).get(l) or detail
