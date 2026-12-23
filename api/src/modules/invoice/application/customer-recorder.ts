import { Injectable, Logger } from '@nestjs/common';
import {
  CUSTOMER_NAME_MAX,
  CustomerDirectory,
} from '../domain/customer-directory';
import type { Invoice } from '../domain/invoice';
import { ANONYMOUS_CUSTOMER_NAME } from '../domain/invoice-domain.service';

/** CPF, or CNPJ (letters allowed in the first 12), without punctuation. */
const TAX_ID = /^(\d{11}|[0-9A-Z]{12}\d{2})$/;
const EMAIL_MAX = 255;

/**
 * Remembers the customer of an invoice that was just accepted, so the next invoice for the
 * same CPF/CNPJ (or the same customer abroad, by NIF) needs no name. Best effort: it never fails or delays an emission.
 */
@Injectable()
export class CustomerRecorder {
  private readonly logger = new Logger(CustomerRecorder.name);

  constructor(private readonly directory: CustomerDirectory) {}

  /**
   * Saves the customer of a note imported from the portal, only when it is not saved yet. A customer
   * abroad is left out: the imported note does not carry the country and address the directory needs.
   */
  async rememberImported(invoice: Invoice): Promise<void> {
    const { customerSnapshot: customer, issuedAt } = invoice.toSnapshot();
    const name = customer?.name?.trim();
    if (
      !customer?.taxId ||
      !TAX_ID.test(customer.taxId) ||
      !name ||
      name === ANONYMOUS_CUSTOMER_NAME ||
      name.length > CUSTOMER_NAME_MAX
    )
      return;
    const email = customer.email?.trim();
    try {
      await this.directory.addImported(
        { tenantId: invoice.tenantId, environment: invoice.environment },
        {
          taxId: customer.taxId,
          name,
          email: email && email.length <= EMAIL_MAX ? email : null,
          usedAt: issuedAt ?? new Date(),
        },
      );
    } catch (error) {
      // Only the kind of error: a database message can quote the customer.
      this.logger.warn(
        `Could not save the customer of imported invoice ${invoice.id}: ${error instanceof Error ? error.name : 'unknown error'}`,
      );
    }
  }

  async rememberFrom(invoice: Invoice): Promise<void> {
    const customer = invoice.toSnapshot().customerSnapshot;
    // No document (and not a customer abroad), or only the placeholder name: nothing worth remembering.
    if (!customer?.taxId && !customer?.foreign) return;
    const name = customer.name?.trim();
    if (
      !name ||
      name === ANONYMOUS_CUSTOMER_NAME ||
      name.length > CUSTOMER_NAME_MAX
    )
      return;
    const scope = {
      tenantId: invoice.tenantId,
      environment: invoice.environment,
    };
    try {
      if (customer.foreign)
        await this.directory.rememberForeign(scope, {
          name,
          email: customer.email ?? null,
          foreign: customer.foreign,
        });
      else
        await this.directory.remember(scope, {
          taxId: customer.taxId!,
          name,
          email: customer.email ?? null,
        });
    } catch (error) {
      this.logger.warn(
        `Could not remember the customer of invoice ${invoice.id}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}
