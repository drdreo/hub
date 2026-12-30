type NamedControl = { value: string };

/** Structurally compatible with Angular's ValidatorFn, so this lib does not need @angular/forms. */
export function roomNameValidator(nameRe: RegExp) {
    return (control: NamedControl): { forbiddenName: { value: string } } | null => {
        const allowed = nameRe.test(control.value);
        return allowed ? null : { forbiddenName: { value: control.value } };
    };
}
